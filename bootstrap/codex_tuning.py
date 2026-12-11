"""What the Council tunes in Codex, automatically, on whatever plan the owner has.

- The model: Codex caches the account's own model list (models_cache.json), ranked by OpenAI with its go-to model
  first. Where the owner set no `model`, the Council sets the first-listed one, so sessions and every role (which
  inherit it) run on the account's best model; each install refreshes it. Plans differ, so no name is shipped.
- The effort: roles use light, everyday, deep (general review), security (security and regulated review) or
  strategic (architecture, planning and strategy) weights. Each sets reasoning effort, stepped down
  to the highest level the model offers. The shared agent files state a role's weight in Claude Code's `model:`
  field, so WEIGHT_BY_DECLARED is the one place Codex reads those names; a role stating none takes it from its kind.
- council-models.toml, optional, picks other models from the account's list per weight; its deep pick also becomes
  `/review`'s model.
- Codex compacts after a reply once the context is 80% full, so an idle thread doesn't make the next turn re-read all
  of it. The Council's lines go at the top of config.toml only where the owner set none, and come out on uninstall
  only while they are still the Council's.
"""
from __future__ import annotations

import hashlib
import json
import re
import tomllib
from pathlib import Path

WEIGHT_BY_DECLARED = {'haiku': 'light', 'sonnet': 'everyday', 'opus': 'deep', 'fable': 'strategic'}
EFFORTS = {'light': 'low', 'everyday': 'medium', 'deep': 'high', 'security': 'xhigh', 'strategic': 'xhigh'}
LEVELS = ('low', 'medium', 'high', 'xhigh')
KNOWN_EFFORTS = frozenset((*LEVELS, 'none', 'minimal', 'max', 'ultra'))
STRATEGIC_ROLES = {'architect', 'planner', 'strategy-reviewer'}
SECURITY_ROLES = {'security-reviewer', 'compliance-reviewer', 'payments-reviewer',
                  'health-reviewer', 'education-reviewer', 'risk-reviewer'}
ROLE_KEYS = {'model', 'model_reasoning_effort'}
CHOICES = 'council-models.toml'
LEGACY_COMPACT_LINE = 'model_post_turn_compact_threshold_percent = 80  # The Council: compact after a reply once 80% full.\n'
COUNCIL_LINES = re.compile(r'\A(?:[a-z_]+ = [^\n]*  # The Council: [^\n]*\n)*')


def _config_line(key: str, value, note: str) -> str:
    assignment = f'{key} = {json.dumps(value)}'
    receipt = hashlib.sha256(assignment.encode('utf-8')).hexdigest()
    return f'{assignment}  # The Council: {note}. [sha256={receipt}]\n'


COMPACT_LINE = _config_line('model_post_turn_compact_threshold_percent', 80,
                            'compact after a reply once 80% full')


def _read(path: Path) -> bytes | None:
    return path.read_bytes() if path.exists() else None


def _models(home: Path) -> list[dict] | None:
    """The account's models as Codex caches them; None before Codex has fetched the list."""
    raw = _read(home / 'models_cache.json')
    if raw is None:
        return None
    cached = json.loads(raw)
    models = cached.get('models', []) if isinstance(cached, dict) else cached
    return [m for m in models if isinstance(m, dict) and isinstance(m.get('slug'), str)]


def _levels(models: list[dict] | None, slug: str | None) -> set | None:
    found = [m for m in models or [] if m['slug'] == slug]
    return {level.get('effort') for level in found[0].get('supported_reasoning_levels', [])} if found else None


def _step(effort: str, models: list[dict] | None, model: str | None) -> str | None:
    """The highest level up to `effort` that `model` offers; None where its levels are unknown."""
    offered = _levels(models, model)
    if offered is None:
        return None
    return max((level for level in LEVELS[:LEVELS.index(effort) + 1] if level in offered), key=LEVELS.index, default=None)


def top_model(home: Path) -> str | None:
    """The account's first-listed model: OpenAI's own ranking puts its go-to model first."""
    listed = [m for m in _models(home) or [] if m.get('visibility') == 'list' and isinstance(m.get('priority'), int)]
    return min(listed, key=lambda m: m['priority'])['slug'] if listed else None


def weight_for(slug: str, text: str) -> str | None:
    """A role's weight; None for a role that keeps the parent's effort."""
    if slug in SECURITY_ROLES:
        return 'security'
    if slug in STRATEGIC_ROLES:
        return 'strategic'
    front = re.match(r'^---\r?\n(.*?)\r?\n---\r?\n', text, re.S)
    declared = re.search(r'^model:\s*([a-z]+)\s*$', front.group(1), re.M) if front else None
    if declared and declared.group(1) in WEIGHT_BY_DECLARED:
        return WEIGHT_BY_DECLARED[declared.group(1)]
    return 'deep' if slug.endswith('-reviewer') else None


def load_choices(home: Path) -> dict[str, dict[str, str]]:
    """The owner's optional picks per weight, checked against this account's model list; {} where they made none."""
    path = home / CHOICES
    if not path.exists():
        return {}
    choices = tomllib.loads(path.read_text(encoding='utf-8'))
    models = _models(home)
    for weight, pick in choices.items():
        if (weight not in EFFORTS or not isinstance(pick, dict) or not pick or set(pick) - {'model', 'effort'}
                or not all(isinstance(value, str) for value in pick.values())):
            raise ValueError(f'{path}: [{weight}] must be one of {sorted(EFFORTS)} with a model and/or an effort')
        model, effort = pick.get('model', session_model(home)), pick.get('effort')
        levels = _levels(models, model)
        if models is not None and 'model' in pick and levels is None:
            raise ValueError(f'{path}: [{weight}] model {model!r} is not in this account\'s model list')
        if effort is not None and effort not in KNOWN_EFFORTS:
            raise ValueError(f'{path}: [{weight}] unknown effort {effort!r}')
        if effort is not None and levels is not None and effort not in levels:
            raise ValueError(f'{path}: [{weight}] {model} offers no {effort!r} effort')
        if effort is None and levels is not None and _step(EFFORTS[weight], models, model) is None:
            raise ValueError(f'{path}: [{weight}] {model} offers no compatible default effort')
    return choices


def session_model(home: Path) -> str | None:
    """The post-install inherited model, excluding unchanged Council-owned settings."""
    config = _read(home / 'config.toml')
    owner_config = without_council_lines(config)
    owner_config = config if owner_config is None else owner_config
    pinned = tomllib.loads(owner_config.decode('utf-8')).get('model') if owner_config else None
    return pinned if isinstance(pinned, str) else top_model(home)


def role_settings(slug: str, text: str, home: Path) -> list[tuple[str, str]]:
    """The model and effort keys a role's agent file carries: the owner's pick where made, else its weight's effort."""
    weight = weight_for(slug, text)
    if weight is None:
        return []
    pick = load_choices(home).get(weight, {})
    models, model = _models(home), pick.get('model') or session_model(home)
    effort = pick.get('effort') or _step(EFFORTS[weight], models, model)
    if effort is None and _levels(models, model) is not None:
        raise ValueError(f'{home}: {model} offers no compatible effort for {weight}')
    effort = effort or min(EFFORTS[weight], 'high', key=LEVELS.index)  # levels unknown: every model offers up to high
    return ([('model', pick['model'])] if 'model' in pick else []) + [('model_reasoning_effort', effort)]


def untuned_config(home: Path) -> bytes | None:
    """config.toml without the Council's lines; None when it holds none."""
    return without_council_lines(_read(home / 'config.toml'))


def without_council_lines(config: bytes | None) -> bytes | None:
    if config is None:
        return None
    text = config.decode('utf-8')
    prefix = COUNCIL_LINES.match(text).group()
    kept_lines = []
    for line in prefix.splitlines(keepends=True):
        assignment, comment = line.rsplit('  # The Council: ', 1)
        receipt = re.search(r' \[sha256=([0-9a-f]{64})\]\n\Z', comment)
        owned = receipt is not None and receipt.group(1) == hashlib.sha256(assignment.encode('utf-8')).hexdigest()
        # Only this exact legacy value is known. Unreceipted model choices may have been edited by the owner.
        if not owned and line != LEGACY_COMPACT_LINE:
            kept_lines.append(line)
    kept = ''.join(kept_lines) + text[len(prefix):]
    return kept.encode('utf-8') if kept != text else None


def tuned_config(home: Path) -> bytes | None:
    """config.toml with the Council's current lines where the owner set none; None when it needs no change."""
    config, choices, models, top = _read(home / 'config.toml'), load_choices(home), _models(home), top_model(home)
    base = without_council_lines(config)
    base = (config or b'') if base is None else base
    present = tomllib.loads(base.decode('utf-8'))
    model = present['model'] if isinstance(present.get('model'), str) else top
    council = (('model_post_turn_compact_threshold_percent', 80, 'compact after a reply once 80% full'),
               ('model', top, "your account's first-listed model (models_cache.json)"),
               ('model_reasoning_effort', _step('high', models, model), 'code at high effort'),
               ('plan_mode_reasoning_effort', _step('xhigh', models, model), 'plan at the top effort, up to xhigh'),
               ('review_model', choices.get('deep', {}).get('model'), '/review on your deep pick (council-models.toml)'))
    lines = ''.join(_config_line(key, value, note)
                    for key, value, note in council if value is not None and key not in present)
    tuned = lines.encode('utf-8') + base  # top-level keys must come before any table
    tomllib.loads(tuned.decode('utf-8'))
    return tuned if tuned != (config or b'') else None


def agent_ok(parsed: dict) -> bool:
    """Whether an installed agent file holds the generated keys plus, at most, string model and effort keys."""
    return (set(parsed) - ROLE_KEYS == {'name', 'description', 'developer_instructions'}
            and all(isinstance(parsed.get(key, ''), str) for key in ROLE_KEYS))


def write_config(home: Path, content: bytes | None, dry_run: bool, write) -> str:
    """Applies the Council's config.toml lines with `write(path, bytes, mode)`; what happened, for the result."""
    path = home / 'config.toml'
    if content is None:
        return 'unchanged'
    if path.is_symlink():
        return 'left alone (a symlink): add the Council lines yourself'
    if content == b'':  # only the Council's lines were there: Codex reads a missing config.toml the same way
        if not dry_run:
            path.unlink()
        return 'removed'
    if not dry_run:
        write(path, content, path.stat().st_mode & 0o777 if path.exists() else 0o600)
    return 'updated'
