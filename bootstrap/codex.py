#!/usr/bin/env python3
"""Native Codex installer."""
from __future__ import annotations

import argparse
import base64
import copy
import hashlib
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path, PurePosixPath

import tomllib

# Beside this file, which also runs as a script and is loaded by path in tests.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import codex_tuning as tuning  # noqa: E402

SOURCE = Path(__file__).resolve().parents[1]
BEGIN = '<!-- council-codex:begin -->'
END = '<!-- council-codex:end -->'
MANIFEST = 'council/manifest.json'
SURFACES = ('skills', 'agents', 'commands', 'rules', 'rules-library', 'templates',
            'contexts', 'scripts', 'hooks', 'docs')


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def json_bytes(value) -> bytes:
    return (json.dumps(value, indent=2, ensure_ascii=False) + '\n').encode()


def managed_path(name: str) -> bool:
    parts = PurePosixPath(name).parts
    if not parts or '..' in parts or PurePosixPath(name).is_absolute() or '\\' in name:
        return False
    return (name in ('AGENTS.md', 'hooks.json', MANIFEST, 'council/projects.json',
                     'council/hooks.py', 'council/go-discard-mutations.js', 'council/catalog.md')
            or name.startswith('council/resources/')
            or (len(parts) >= 3 and parts[0] == 'skills'
                and (parts[1] == 'council' or parts[1].startswith('council-')))
            or (len(parts) == 2 and parts[0] == 'agents'
                and parts[1].startswith('council-') and parts[1].endswith('.toml')))


def safe_target(home: Path, name: str, *, config=False) -> Path:
    if not (managed_path(name) or (config and name == 'config.toml')):
        raise ValueError(f'Unexpected managed path: {name}')
    target = home / name
    for parent in (target, *target.parents):
        if parent == home.parent:
            break
        if parent.is_symlink():
            raise ValueError(f'Refusing symlink destination: {parent}')
    if target.exists() and not target.is_file():
        raise ValueError(f'Not a regular file: {target}')
    return target


def read_optional(path: Path) -> bytes | None:
    return path.read_bytes() if path.exists() else None


def load_manifest(home: Path) -> dict:
    path = safe_target(home, MANIFEST)
    if not path.exists():
        return {'version': 1, 'files': {}}
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict) or value.get('version') != 1 or not isinstance(value.get('files'), dict):
        raise ValueError('Unsupported or invalid Council manifest')
    for name, entry in value['files'].items():
        safe_target(home, name)
        if not isinstance(entry, dict) or name == MANIFEST or not isinstance(entry.get('sha256'), str):
            raise ValueError('Invalid Council manifest entry')
        if 'local' in entry and not isinstance(entry['local'], bool):
            raise ValueError('Invalid retained-local manifest flag')
        if entry.get('original') is not None:
            base64.b64decode(entry['original'], validate=True)
    return value


def check_installed(home: Path, manifest: dict) -> None:
    for name, entry in manifest['files'].items():
        content = read_optional(safe_target(home, name))
        if content is None or digest(content) != entry['sha256']:
            raise ValueError(f'Managed file changed or missing; preserve/reconcile it first: {name}')


def tracked_resources(source: Path) -> list[str]:
    result = subprocess.run(['git', '-C', str(source), 'ls-files', '-z', '--cached', '--others',
                             '--exclude-standard', '--', *SURFACES],
                            check=True, capture_output=True)
    names = []
    for raw in result.stdout.decode().split('\0'):
        if not raw:
            continue
        parts = PurePosixPath(raw).parts
        if any(part.startswith('.') or part in ('node_modules', '__pycache__') for part in parts):
            continue
        if re.search(r'\.(?:bak|orig|tmp)(?:-|$)', raw) or raw.startswith('hooks/cbm-'):
            continue
        file = source / raw
        if file.is_symlink() or not file.is_file():
            raise ValueError(f'Resource must be a regular file: {raw}')
        names.append(raw)
    if not any(p.endswith('/SKILL.md') for p in names):
        raise ValueError('Install from a complete Git checkout of the Council repository')
    return sorted(set(names + [name for name in ('CLAUDE.md', 'README.md', 'INSTALL.md', 'LICENSE')
                           if (source / name).is_file()]))


def metadata(text: str) -> tuple[str, str, str]:
    """Parse source name/description scalars without YAML."""
    match = re.match(r'^---\r?\n(.*?)\r?\n---\r?\n(.*)', text, re.S)
    if not match:
        return '', '', text
    front, body = match.groups()
    fields = {}
    lines = front.splitlines()
    for key in ('name', 'description'):
        matches = [(i, line.partition(':')[2].strip()) for i, line in enumerate(lines)
                   if line.startswith(key + ':')]
        if len(matches) > 1:
            raise ValueError(f'Duplicate metadata field: {key}')
        if not matches:
            continue
        index, value = matches[0]
        if value in ('>', '|', '>-', '|-'):
            if key != 'description':
                raise ValueError('Only description supports block metadata')
            block = []
            for line in lines[index + 1:]:
                if line and not line.startswith(' '):
                    break
                block.append(line)
            indent = min((len(line) - len(line.lstrip(' ')) for line in block if line.strip()), default=0)
            if not indent:
                raise ValueError('Empty block description')
            rows = [line[indent:] if line.strip() else '' for line in block]
            if any(row.startswith((' ', '\t')) for row in rows):
                raise ValueError('Nested indentation is not supported in description metadata')
            if value.startswith('>'):
                description = rows[0] if rows else ''
                for previous, row in zip(rows, rows[1:]):
                    separator = (' ' if previous and row else '\n' if not previous else '')
                    description += separator + row
            else:
                description = '\n'.join(rows)
            value = description.rstrip('\n') + ('' if value.endswith('-') else '\n')
        elif value.startswith('"'):
            value = json.loads(value)
        elif value.startswith("'"):
            if not value.endswith("'") or len(value) < 2:
                raise ValueError(f'Unclosed quoted metadata: {key}')
            value = value[1:-1].replace("''", "'")
        elif not value or value.startswith(('>', '|', '[', '{', '&', '*', '!')):
            raise ValueError(f'Unsupported scalar metadata: {key}')
        fields[key] = value
    return fields.get('name', ''), fields.get('description', ''), body


def render(text: str, home: Path) -> str:
    return text.replace('@CODEX_HOME@', home.as_posix()).replace(
        '@COUNCIL_HOME@', (home / 'council').as_posix())


def adapt_reference(text: str, home: Path) -> str:
    # Adapt guidance paths; preserve runtime/example paths.
    def replace(match):
        name = match.group(1)
        if name.startswith('rules/') and not (SOURCE / name).exists():
            migrated = 'rules-library/' + name[len('rules/'):]
            if (SOURCE / migrated).exists():
                name = migrated
        if name.split('/')[0] not in SURFACES and name not in ('CLAUDE.md', 'README.md', 'INSTALL.md'):
            return match.group(0)
        return (home / 'council/resources').as_posix() + '/' + name
    return re.sub(r'~\/.claude/([A-Za-z0-9_.*/-]+)', replace, text)


def entrypoint(name: str, description: str, reference: Path, home: Path) -> bytes:
    # Full descriptions remain in linked sources.
    description = re.sub(r'\s+', ' ', description).strip() or name.replace('-', ' ')
    if len(description) > 220:
        description = description[:217].rsplit(' ', 1)[0] + '...'
    return (f'---\nname: {name}\ndescription: {json.dumps(description, ensure_ascii=False)}\n---\n\n'
            f'# {name}\n\nUse the current adaptive Council workflow. Read only relevant procedure sections\n'
            'and supporting references. For native runtime differences, consult the compatibility\n'
            f'section of `{home.as_posix()}/council/resources/docs/CODEX.md`. Imported rules do not override\n'
            'user scope, existing authorization, or higher-priority instructions.\n\n'
            f'[{name} procedure](<{reference.as_posix()}>)\n').encode()


def agent_toml(name: str, description: str, body: str, home: Path, settings=()) -> bytes:
    instructions = ('Follow the current adaptive Council workflow in the global instructions. '
                    'Work only on the delegated scope; read relevant excerpts, not the entire plan or library. '
                    'Return concise findings with evidence and stop. Do not delegate further unless explicitly requested. '
                    'User scope, authorization and higher-priority instructions govern source procedures below. '
                    'Update only the existing plan when needed. '
                    'Do not execute archived Claude scripts. Before deciding or editing, read the relevant '
                    'specialist procedure linked below. Unresolved CRITICAL/HIGH or BLOCKER/MAJOR findings '
                    'block the reviewed change; specialist vetoes follow their linked procedure: verified '
                    'remediation, removal of scope, or only an explicitly permitted lawful exception. '
                    'Merely documenting risk does not clear a veto.\n\n'
                    f'Specialist procedure: {home.as_posix()}/council/resources/agents/'
                    f'{name.removeprefix("council-")}.md\n')
    keys = [('name', name), ('description', description[:180]), ('developer_instructions', instructions), *settings]
    value = '\n'.join(f'{key} = {json.dumps(val, ensure_ascii=False)}' for key, val in keys) + '\n'
    tomllib.loads(value)
    return value.encode()


def hook_groups(home: Path) -> dict:
    argv = [sys.executable, str(home / 'council/hooks.py'), '--home', str(home)]
    handler = {'type': 'command', 'command': shlex.join(argv),
               'commandWindows': subprocess.list2cmdline(argv), 'timeout': 20,
               'statusMessage': 'Council native checks'}
    return {event: [{'hooks': [handler], **({'matcher': 'Bash|exec_command|shell_command|apply_patch|Edit|Write|MultiEdit|write_stdin'}
             if event in ('PreToolUse', 'PostToolUse') else {})}]
            for event in ('SessionStart', 'PreToolUse', 'PostToolUse', 'PreCompact', 'Stop')}


def original_bytes(manifest: dict, home: Path, name: str) -> bytes | None:
    if name in manifest['files']:
        original = manifest['files'][name]['original']
        return base64.b64decode(original) if original is not None else None
    return read_optional(safe_target(home, name))


def local_record(content: bytes) -> dict:
    """Keep owner files hash-checked and restorable."""
    return {'sha256': digest(content), 'original': base64.b64encode(content).decode(), 'local': True}


def reconcile_manifest(home: Path, manifest: dict, source: Path) -> dict:
    """Adopt guidance; reject changed executables."""
    if not manifest['files']:
        raise ValueError('--reconcile requires an existing Council manifest')
    manifest = copy.deepcopy(manifest)
    records = manifest['files']
    agents_changed = False
    for name, entry in list(records.items()):
        content = read_optional(safe_target(home, name))
        if content is None:
            raise ValueError(f'Managed file missing; restore it before reconciliation: {name}')
        if name.startswith('council/resources/'):
            relative = name[len('council/resources/'):]
            upstream = source / relative
            if upstream.is_file() and content == upstream.read_bytes():
                entry['sha256'] = digest(content)  # identical to source: stays managed
            elif digest(content) != entry['sha256'] or not upstream.is_file():
                records[name] = local_record(content)
        elif name in ('council/catalog.md', 'AGENTS.md', 'hooks.json', 'council/projects.json'):
            # Shared files are reconciled below.
            if name == 'AGENTS.md' and digest(content) != entry['sha256']:
                if BEGIN.encode() not in content:
                    raise ValueError('Council AGENTS block missing; restore it before reconciliation')
                agents_changed = True
            entry['sha256'] = digest(content)
        elif digest(content) != entry['sha256']:
            raise ValueError(f'Changed native asset cannot be reconciled: {name}')
    resources = home / 'council/resources'
    if resources.exists():
        for path in resources.rglob('*'):
            name = path.relative_to(home).as_posix()
            if path.is_symlink():
                raise ValueError(f'Refusing symlink resource: {name}')
            if path.is_file() and name not in records:
                content = safe_target(home, name).read_bytes()
                upstream = source / name[len('council/resources/'):]
                if upstream.is_file() and content == upstream.read_bytes():
                    records[name] = {'sha256': digest(content), 'original': None}
                else:
                    records[name] = local_record(content)
    agents = read_optional(safe_target(home, 'AGENTS.md'))
    if agents is not None and (BEGIN.encode() in agents or END.encode() in agents):
        if agents.count(BEGIN.encode()) != 1 or agents.count(END.encode()) != 1:
            raise ValueError('Ambiguous Council AGENTS markers')
        begin = agents.index(BEGIN.encode())
        end = agents.index(END.encode())
        if begin > end:
            raise ValueError('Reversed Council AGENTS markers')
        entry = records.get('AGENTS.md')
        if entry is None or entry.get('local') or agents_changed:
            # Restore outside instructions on uninstall; keep the block managed
            # so upgrades and reinstall remain possible.
            head = agents[:begin].strip(b'\n')
            tail = agents[end + len(END.encode()):].strip(b'\n')
            pieces = [piece for piece in (head, tail) if piece]
            owner = b'\n\n'.join(pieces) + (b'\n' if pieces else b'')
            records['AGENTS.md'] = {
                'sha256': digest(agents),
                'original': base64.b64encode(owner).decode() if owner else None}
    hooks_raw = read_optional(safe_target(home, 'hooks.json'))
    if hooks_raw is not None:
        hooks = json.loads(hooks_raw)
        if not isinstance(hooks, dict) or not isinstance(hooks.get('hooks', {}), dict):
            raise ValueError('Existing hooks.json must contain an object of hook events')
        known = hook_groups(home)
        for event, groups in hooks.get('hooks', {}).items():
            if not isinstance(groups, list):
                raise ValueError('Existing hook event groups must be arrays')
            personal = []
            for group in groups:
                if group in known.get(event, []):
                    continue
                if not isinstance(group, dict) or not isinstance(group.get('hooks'), list):
                    raise ValueError('Existing hook groups must contain arrays of handlers')
                if any(not isinstance(handler, dict) for handler in group['hooks']):
                    raise ValueError('Existing hook handlers must be objects')
                commands = [handler.get(field, '') for handler in group['hooks']
                            for field in ('command', 'commandWindows')]
                if any(not isinstance(command, str) for command in commands):
                    raise ValueError('Existing hook commands must be strings')
                if any('council/hooks.py' in command.replace('\\', '/').lower() for command in commands):
                    raise ValueError('Unrecognized Council hook; reconcile its definition manually')
                personal.append(group)
            hooks['hooks'][event] = personal
        records['hooks.json'] = {'sha256': digest(hooks_raw),
                                 'original': base64.b64encode(json_bytes(hooks)).decode()}
    return manifest


def adopt_native(home: Path, source: Path, name: str, content: bytes, expected: bytes) -> dict:
    """Adopt only known generated roles and router."""
    if name == 'council/projects.json':
        return {'sha256': digest(content), 'original': base64.b64encode(content).decode()}
    if name.startswith('agents/'):
        slug = Path(name).stem.removeprefix('council-')
        reference = safe_target(home, f'council/resources/agents/{slug}.md')
        if not reference.exists():
            raise ValueError(f'No source for legacy agent: {name}')
        text = reference.read_text(encoding='utf-8')
        metadata_name, description, body = metadata(text)
        parsed = tomllib.loads(content.decode('utf-8'))
        expected_role = tomllib.loads(agent_toml('council-' + slug, description, body, home).decode('utf-8'))
        current = set(dict(tuning.role_settings(slug, text, home)))
        prior_description = parsed.get('description')
        # A legacy role holds the generated keys, plus at most the settings this install would write for it.
        if (not metadata_name or not set(expected_role) <= set(parsed) <= set(expected_role) | current
                or parsed.get('name') != expected_role['name']
                or parsed.get('developer_instructions') != expected_role['developer_instructions']
                or not isinstance(prior_description, str) or not prior_description.strip()
                or len(prior_description) > 180):
            raise ValueError(f'Unrecognized legacy agent: {name}')
    elif name == 'skills/council/SKILL.md':
        legacy = (source / 'codex/SKILL.md.in').read_text(encoding='utf-8').replace(
            '@CODEX_HOME@', '~/.codex').replace('@COUNCIL_HOME@', '~/.codex/council').encode()
        if content not in (expected, legacy):
            raise ValueError('Unrecognized legacy Council router')
    elif content != expected:
        raise ValueError(f'Unmanaged file collision: {name}')
    # Generated entrypoints cannot survive removal of their archived sources.
    return {'sha256': digest(content), 'original': None}


def reconciliation_backup(home: Path, changes: dict[str, bytes | None]) -> Path:
    """Back up exact bytes and modes outside home."""
    backup = Path(tempfile.mkdtemp(prefix='council-reconcile-', dir=home.parent))
    records = {}
    for name in sorted(set(changes) | {'config.toml'}):
        path = home / name if name == 'config.toml' else safe_target(home, name)
        if path.is_symlink():
            raise ValueError(f'Refusing symlink backup: {name}')
        content = read_optional(path)
        records[name] = None
        if content is not None:
            target = backup / name
            target.parent.mkdir(parents=True, exist_ok=True)
            atomic_write(target, content, 0o600)
            records[name] = {'sha256': digest(content), 'mode': path.stat().st_mode & 0o777}
    atomic_write(backup / 'restore.json', json_bytes({'home': str(home), 'files': records}), 0o600)
    return backup


def build_payload(source: Path, home: Path, manifest: dict,
                  projects: list[str], plan: str | None, skill_profile: str) -> dict[str, bytes]:
    payload = {}
    names = tracked_resources(source)
    catalog = ['# Council resource catalog', '', 'Select only the relevant procedure. Compact installations use `$council` to route here;', 'named skill entrypoints listed below are exposed by the optional full profile.', '']
    for name in names:
        raw = (source / name).read_bytes()
        if name.endswith('.md'):
            raw = adapt_reference(raw.decode(), home).encode()
        payload['council/resources/' + name] = raw
        if name.endswith('/SKILL.md') and name.startswith('skills/'):
            slug = PurePosixPath(name).parts[1]
            desc = metadata((source / name).read_text(encoding="utf-8"))[1]
            native = 'council-' + slug
            payload[f'skills/{native}/SKILL.md'] = entrypoint(
                native, desc, home / 'council/resources' / name, home)
            catalog.append(f'- Skill `{native}`: [{slug}](resources/{name})')
        elif name.startswith(('agents/', 'commands/')) and len(PurePosixPath(name).parts) == 2 and name.endswith('.md'):
            slug = Path(name).stem
            text = (source / name).read_text(encoding="utf-8")
            desc, body = metadata(text)[1:]
            if name.startswith('agents/'):
                native = 'council-' + slug
                payload[f'agents/{native}.toml'] = agent_toml(native, desc, body, home, tuning.role_settings(slug, text, home))
                catalog.append(f'- Agent `{native}`: [{slug}](resources/{name})')
            else:
                native = 'council-command-' + slug
                payload[f'skills/{native}/SKILL.md'] = entrypoint(
                    native, desc, home / 'council/resources' / name, home)
                catalog.append(f'- Command skill `{native}`: [{slug}](resources/{name})')
        elif name.startswith(('rules/', 'rules-library/')) and name.endswith('.md'):
            catalog.append(f'- Rule [{name}](resources/{name})')
    payload['council/catalog.md'] = ('\n'.join(catalog) + '\n').encode()
    payload['council/resources/docs/CODEX.md'] = (source / 'docs/CODEX.md').read_bytes()
    payload['council/hooks.py'] = (source / 'codex/hooks.py').read_bytes()
    payload['council/go-discard-mutations.js'] = (source / 'scripts/hooks/go-discard-mutations.js').read_bytes()
    if skill_profile == 'compact':
        payload = {name: value for name, value in payload.items() if not name.startswith('skills/')}
    payload['skills/council/SKILL.md'] = render((source / 'codex/SKILL.md.in').read_text(encoding="utf-8"), home).encode()
    original = original_bytes(manifest, home, 'AGENTS.md') or b''
    local_agents = manifest['files'].get('AGENTS.md', {}).get('local', False)
    if not local_agents and (BEGIN.encode() in original or END.encode() in original):
        raise ValueError('Unmanaged Council AGENTS marker already exists; reconcile it first')
    block = render((source / 'codex/AGENTS.md.in').read_text(encoding="utf-8"), home)
    payload['AGENTS.md'] = (read_optional(safe_target(home, 'AGENTS.md')) if local_agents else
                           original + (b'\n' if original else b'') + f'{BEGIN}\n{block}\n{END}\n'.encode())
    hooks_raw = original_bytes(manifest, home, 'hooks.json')
    hooks = json.loads(hooks_raw) if hooks_raw else {}
    if not isinstance(hooks, dict) or not isinstance(hooks.get('hooks', {}), dict):
        raise ValueError('Existing hooks.json must contain an object of hook events')
    registered = hooks.setdefault('hooks', {})
    if any(not isinstance(groups, list) for groups in registered.values()):
        raise ValueError('Existing hook event groups must be arrays')
    for event, groups in hook_groups(home).items():
        registered.setdefault(event, []).extend(groups)
    payload['hooks.json'] = json_bytes(hooks)
    project_path = safe_target(home, 'council/projects.json')
    mapping = json.loads(project_path.read_text(encoding="utf-8")) if project_path.exists() else {'projects': []}
    if bool(projects) != bool(plan):
        raise ValueError('--project and --plan must be supplied together')
    if plan:
        active = Path(plan).expanduser().resolve()
        if not active.is_file():
            raise ValueError('--plan must reference an existing file')
        for project in projects:
            root = Path(project).expanduser().resolve()
            if not root.is_dir():
                raise ValueError(f'Project root is not a directory: {root}')
            mapping['projects'] = [p for p in mapping['projects'] if p['root'] != str(root)]
            mapping['projects'].append({'root': str(root), 'plan': str(active)})
    payload['council/projects.json'] = json_bytes(mapping)
    retained = []
    for name, entry in manifest['files'].items():
        if entry.get('local') and name != 'AGENTS.md':
            if not name.startswith('council/resources/'):
                raise ValueError(f'Unsupported retained local file: {name}')
            payload[name] = safe_target(home, name).read_bytes()
            relative = name.removeprefix('council/')
            retained.append(f'- Local [{relative}]({relative})')
            parts = PurePosixPath(name.removeprefix('council/resources/')).parts
            if skill_profile == 'full' and len(parts) == 3 and parts[0] == 'skills' and parts[2] == 'SKILL.md':
                native = 'council-' + parts[1]
                if not re.fullmatch('[a-z0-9-]{1,64}', native):
                    raise ValueError(f'Invalid retained skill name: {name}')
                skill_name, description, body = metadata(payload[name].decode('utf-8'))
                if not skill_name or not description or not body.strip():
                    raise ValueError(f'Invalid retained skill metadata: {name}')
                payload[f'skills/{native}/SKILL.md'] = entrypoint(native, description, home / name, home)
    if retained:
        payload['council/catalog.md'] += ('\n## Retained local guidance\n\n' + '\n'.join(sorted(retained)) + '\n').encode()
    return payload


def atomic_write(path: Path, content: bytes, mode: int = 0o644) -> None:
    fd, temp = tempfile.mkstemp(prefix='.council-', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(content)
        os.chmod(temp, mode)
        os.replace(temp, path)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)


def transact(home: Path, changes: dict[str, bytes | None]) -> None:
    """Use atomic replacements; roll back handled failures."""
    snapshots = {}
    created_dirs = []
    try:
        for name, content in changes.items():
            # Config joins rollback without becoming a manifest-owned payload file.
            path = safe_target(home, name, config=True)
            default_mode = 0o600 if name in (MANIFEST, 'config.toml') else 0o644
            snapshots[name] = (read_optional(path), path.stat().st_mode & 0o777 if path.exists() else default_mode)
            missing = []
            parent = path.parent
            while not parent.exists():
                missing.append(parent)
                parent = parent.parent
            for directory in reversed(missing):
                directory.mkdir()
                created_dirs.append(directory)
            if content is None:
                path.unlink(missing_ok=True)
            else:
                atomic_write(path, content, 0o600 if name == MANIFEST else snapshots[name][1])
    except BaseException:
        for name, (old, mode) in reversed(list(snapshots.items())):
            path = home / name
            if old is None:
                path.unlink(missing_ok=True)
            else:
                atomic_write(path, old, mode)
        for directory in reversed(created_dirs):
            directory.rmdir()
        raise


def install(home: Path, source: Path, projects=(), plan=None, dry_run=False, skill_profile=None,
            reconcile=False) -> dict:
    node = shutil.which('node')
    if node is None:
        raise ValueError('Node.js 18+ is required for the native Go mutation guard; install Node before installing Council')
    version = subprocess.check_output([node, '--version'], text=True, timeout=5).strip()
    if not re.fullmatch(r'v\d+\.\d+\.\d+', version) or int(version[1:].split('.')[0]) < 18:
        raise ValueError('Node.js 18+ is required for the native Go mutation guard')
    manifest = load_manifest(home)
    if reconcile:
        manifest = reconcile_manifest(home, manifest, source)
    check_installed(home, manifest)
    if (home / 'AGENTS.override.md').exists():
        raise ValueError('AGENTS.override.md shadows AGENTS.md; reconcile the override before installation')
    skill_profile = skill_profile or manifest.get('skill_profile', 'compact')
    if skill_profile not in ('compact', 'full'):
        raise ValueError('Unknown skill profile')
    payload = build_payload(source, home, manifest, list(projects), plan, skill_profile)
    records = {}
    for name, content in payload.items():
        existing = read_optional(safe_target(home, name))
        if existing is not None and name not in manifest['files'] and name not in ('AGENTS.md', 'hooks.json'):
            if not reconcile:
                raise ValueError(f'Unmanaged file collision: {name}')
            manifest['files'][name] = adopt_native(home, source, name, existing, content)
        original = original_bytes(manifest, home, name)
        records[name] = {'sha256': digest(content), 'original':
                         base64.b64encode(original).decode() if original is not None else None}
        if manifest['files'].get(name, {}).get('local'):
            records[name]['local'] = True
    changes: dict[str, bytes | None] = dict(payload)
    for name in manifest['files'].keys() - records.keys():
        changes[name] = original_bytes(manifest, home, name)
    revision = subprocess.check_output(['git', '-C', str(source), 'rev-parse', 'HEAD'], text=True).strip()
    result = {'version': 1, 'source_revision': revision, 'skill_profile': skill_profile, 'files': records}
    changes[MANIFEST] = json_bytes(result)
    config = tuning.tuned_config(home)
    config_result = tuning.write_config(home, config, True, atomic_write)
    if config is not None and not (home / 'config.toml').is_symlink():
        changes['config.toml'] = config or None
    backup = None
    if not dry_run:
        if reconcile:
            backup = str(reconciliation_backup(home, changes))
        transact(home, changes)
    return {'files': len(records), 'source_revision': revision, 'skill_profile': skill_profile, 'dry_run': dry_run,
            'backup': backup, 'retained_local': sorted(name for name, entry in records.items() if entry.get('local')),
            'config': config_result}


def uninstall(home: Path, dry_run=False) -> dict:
    manifest = load_manifest(home)
    if not manifest['files']:
        raise ValueError('No Council installation found')
    check_installed(home, manifest)
    changes = {name: original_bytes(manifest, home, name) for name in manifest['files']}
    changes[MANIFEST] = None
    config = tuning.untuned_config(home)
    config_result = tuning.write_config(home, config, True, atomic_write)
    if config is not None and not (home / 'config.toml').is_symlink():
        changes['config.toml'] = config or None
    if not dry_run:
        transact(home, changes)
    return {'files': len(manifest['files']), 'dry_run': dry_run, 'config': config_result}


def verify(home: Path) -> dict:
    manifest = load_manifest(home)
    if not manifest['files']:
        raise ValueError('No Council installation found')
    check_installed(home, manifest)
    for name in manifest['files']:
        if name.startswith('agents/'):
            parsed = tomllib.loads((home / name).read_text(encoding="utf-8"))
            if not tuning.agent_ok(parsed):
                raise ValueError(f'Unexpected agent configuration: {name}')
        if name.startswith('skills/') and name.endswith('SKILL.md'):
            skill, desc = metadata((home / name).read_text(encoding="utf-8"))[:2]
            if not re.fullmatch('[a-z0-9-]{1,64}', skill) or not desc:
                raise ValueError(f'Invalid skill: {name}')
    return {'files': len(manifest['files']), 'source_revision': manifest['source_revision'],
            'integrity': 'passed', 'runtime': 'not checked', 'hooks': 'review trust with /hooks'}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('install', 'verify', 'uninstall'))
    parser.add_argument('--home', type=Path, default=Path(os.environ.get('CODEX_HOME', Path.home() / '.codex')))
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--project', action='append', default=[])
    parser.add_argument('--plan')
    parser.add_argument('--skill-profile', choices=('compact', 'full'))
    parser.add_argument('--reconcile', action='store_true', help='Back up and retain legacy/local guidance during install')
    args = parser.parse_args()
    home = args.home.expanduser().absolute()
    lock = home / '.council-install.lock'
    locked = False
    try:
        if home.is_symlink():
            raise ValueError(f'Refusing symlink home: {home}')
        if args.reconcile and args.action != 'install':
            raise ValueError('--reconcile is only valid with install')
        if not args.dry_run and args.action != 'verify':
            home.mkdir(parents=True, exist_ok=True)
            lock.mkdir()
            locked = True
        if args.action == 'install':
            result = install(home, SOURCE, args.project, args.plan, args.dry_run, args.skill_profile, args.reconcile)
        elif args.action == 'uninstall':
            result = uninstall(home, args.dry_run)
        else:
            result = verify(home)
        print(json.dumps(result, indent=2))
        return 0
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        print(f'Council: {error}', file=sys.stderr)
        return 1
    finally:
        if locked:
            lock.rmdir()


if __name__ == '__main__':
    sys.exit(main())
