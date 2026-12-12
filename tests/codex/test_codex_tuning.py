"""The Council's Codex tuning: role weights, the owner's model picks and the config.toml lines, on any plan."""
import json
from pathlib import Path
import tempfile
import tomllib
import unittest

from test_install import ROOT, installer

tuning = installer.tuning


def agent(model):
    return f'---\nname: x\ndescription: y\nmodel: {model}\n---\nbody\n' if model else '---\nname: x\n---\nbody\n'


class WeightTests(unittest.TestCase):
    def test_security_roles_override_shared_model_labels(self):
        for role in ('security-reviewer', 'compliance-reviewer', 'payments-reviewer',
                     'health-reviewer', 'education-reviewer', 'risk-reviewer'):
            for model in ('haiku', 'sonnet', 'opus', 'fable', 'inherit', None):
                with self.subTest(role=role, model=model):
                    self.assertEqual(tuning.weight_for(role, agent(model)), 'security')

    def test_declared_weights_and_kinds(self):
        self.assertEqual(tuning.weight_for('doc-updater', agent('haiku')), 'light')
        self.assertEqual(tuning.weight_for('build-error-resolver', agent('sonnet')), 'everyday')
        self.assertEqual(tuning.weight_for('code-reviewer', agent('opus')), 'deep')
        # The architect and planner declare opus but are the done-once roles.
        self.assertEqual(tuning.weight_for('architect', agent('opus')), 'strategic')
        self.assertEqual(tuning.weight_for('strategy-reviewer', agent('opus')), 'strategic')
        self.assertIsNone(tuning.weight_for('council-bezos', agent('inherit')))
        self.assertEqual(tuning.weight_for('ux-reviewer', agent(None)), 'deep')

    def test_without_a_model_list_no_model_is_named(self):
        # A shipped model name would break every plan that lacks it; unknown levels stop at high, which every model has.
        with tempfile.TemporaryDirectory() as temp:
            home = Path(temp)
            self.assertEqual(tuning.role_settings('code-reviewer', agent('opus'), home), [('model_reasoning_effort', 'high')])
            self.assertEqual(tuning.role_settings('planner', agent('opus'), home), [('model_reasoning_effort', 'high')])
            self.assertEqual(tuning.role_settings('security-reviewer', agent('opus'), home),
                             [('model_reasoning_effort', 'high')])
            self.assertEqual(tuning.role_settings('council-bezos', agent('inherit'), home), [])
            self.assertIsNone(tuning.top_model(home))


class ChoiceTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        (self.home / 'models_cache.json').write_text(json.dumps({'models': [
            {'slug': 'small-one', 'priority': 3, 'visibility': 'list',
             'supported_reasoning_levels': [{'effort': 'low'}, {'effort': 'medium'}]},
            {'slug': 'big-one', 'priority': 1, 'visibility': 'list',
             'supported_reasoning_levels': [{'effort': level} for level in ('low', 'medium', 'high', 'xhigh')]},
            {'slug': 'hidden-one', 'priority': 0, 'visibility': 'hide', 'supported_reasoning_levels': []}]}))

    def choose(self, text):
        (self.home / tuning.CHOICES).write_text(text)
        return tuning.load_choices(self.home)

    def test_security_defaults_to_xhigh_without_changing_other_reviews(self):
        for role in ('security-reviewer', 'compliance-reviewer', 'payments-reviewer',
                     'health-reviewer', 'education-reviewer', 'risk-reviewer'):
            with self.subTest(role=role):
                self.assertEqual(tuning.role_settings(role, agent('opus'), self.home),
                                 [('model_reasoning_effort', 'xhigh')])
        self.assertEqual(tuning.role_settings('code-reviewer', agent('opus'), self.home),
                         [('model_reasoning_effort', 'high')])
        self.assertEqual(tuning.role_settings('planner', agent('opus'), self.home),
                         [('model_reasoning_effort', 'xhigh')])

    def test_security_steps_down_to_supported_effort(self):
        (self.home / 'config.toml').write_text('model = "small-one"\n')
        self.assertEqual(tuning.role_settings('security-reviewer', agent('opus'), self.home),
                         [('model_reasoning_effort', 'medium')])
        cache = self.home / 'models_cache.json'
        models = json.loads(cache.read_text())
        models['models'][1]['supported_reasoning_levels'] = [{'effort': 'high'}]
        cache.write_text(json.dumps(models))
        (self.home / 'config.toml').write_text('model = "big-one"\n')
        self.assertEqual(tuning.role_settings('risk-reviewer', agent('opus'), self.home),
                         [('model_reasoning_effort', 'high')])

    def test_security_choices_are_independent_of_deep_and_strategic(self):
        self.choose('[deep]\nmodel = "small-one"\neffort = "medium"\n'
                    '[security]\nmodel = "big-one"\neffort = "xhigh"\n')
        self.assertEqual(tuning.role_settings('payments-reviewer', agent('sonnet'), self.home),
                         [('model', 'big-one'), ('model_reasoning_effort', 'xhigh')])
        self.assertEqual(tuning.role_settings('code-reviewer', agent('opus'), self.home),
                         [('model', 'small-one'), ('model_reasoning_effort', 'medium')])
        self.assertEqual(tuning.role_settings('planner', agent('opus'), self.home),
                         [('model_reasoning_effort', 'xhigh')])
        self.assertEqual(tomllib.loads(tuning.tuned_config(self.home).decode())['review_model'], 'small-one')

    def test_security_choice_can_use_an_explicit_supported_effort(self):
        self.choose('[security]\nmodel = "small-one"\neffort = "medium"\n')
        self.assertEqual(tuning.role_settings('health-reviewer', agent('opus'), self.home),
                         [('model', 'small-one'), ('model_reasoning_effort', 'medium')])

    def test_security_choice_rejects_an_unsupported_explicit_effort(self):
        with self.assertRaisesRegex(ValueError, 'offers no'):
            self.choose('[security]\nmodel = "small-one"\neffort = "xhigh"\n')

    def test_security_model_only_choice_uses_its_default_target(self):
        self.choose('[security]\nmodel = "big-one"\n')
        self.assertEqual(tuning.role_settings('education-reviewer', agent('opus'), self.home),
                         [('model', 'big-one'), ('model_reasoning_effort', 'xhigh')])

    def test_installed_security_roles_refresh_and_preserve_owner_config(self):
        original = b'model = "big-one"\nmodel_reasoning_effort = "medium"\n'
        (self.home / 'config.toml').write_bytes(original)
        installed_result = installer.install(self.home, ROOT)
        self.assertFalse(installed_result['dry_run'])
        for role in ('security-reviewer', 'compliance-reviewer', 'payments-reviewer',
                     'health-reviewer', 'education-reviewer', 'risk-reviewer'):
            with self.subTest(role=role):
                installed = tomllib.loads((self.home / f'agents/council-{role}.toml').read_text())
                self.assertEqual(installed['model_reasoning_effort'], 'xhigh')
                self.assertNotIn('model', installed)
        general = tomllib.loads((self.home / 'agents/council-code-reviewer.toml').read_text())
        self.assertEqual(general['model_reasoning_effort'], 'high')
        self.assertEqual(installer.verify(self.home)['integrity'], 'passed')
        self.choose('[security]\nmodel = "small-one"\neffort = "medium"\n')
        refreshed_result = installer.install(self.home, ROOT)
        self.assertEqual(refreshed_result['files'], installed_result['files'])
        refreshed = tomllib.loads((self.home / 'agents/council-security-reviewer.toml').read_text())
        self.assertEqual((refreshed['model'], refreshed['model_reasoning_effort']), ('small-one', 'medium'))
        self.assertEqual(installer.verify(self.home)['integrity'], 'passed')
        self.assertFalse(installer.uninstall(self.home)['dry_run'])
        self.assertEqual((self.home / 'config.toml').read_bytes(), original)

    def test_roles_run_on_the_first_listed_model_with_their_weight_effort(self):
        self.assertEqual(tuning.top_model(self.home), 'big-one')  # hidden models never count
        self.assertEqual(tuning.role_settings('doc-updater', agent('haiku'), self.home), [('model_reasoning_effort', 'low')])
        self.assertEqual(tuning.role_settings('code-reviewer', agent('opus'), self.home), [('model_reasoning_effort', 'high')])
        self.assertEqual(tuning.role_settings('planner', agent('opus'), self.home), [('model_reasoning_effort', 'xhigh')])

    def test_effort_steps_down_to_what_the_model_offers(self):
        # The owner's own model offers up to medium: a reviewer runs at medium rather than at an effort it lacks.
        (self.home / 'config.toml').write_text('model = "small-one"\n')
        self.assertEqual(tuning.role_settings('code-reviewer', agent('opus'), self.home), [('model_reasoning_effort', 'medium')])

    def test_a_config_holding_only_council_lines_is_refreshed(self):
        # Every line is the Council's: a refresh replaces them rather than keeping a stale model as if the owner set it.
        (self.home / 'config.toml').write_text(
            tuning._config_line('model', 'retired-one', "your account's first-listed model (models_cache.json)"))
        self.assertEqual(tomllib.loads(tuning.tuned_config(self.home).decode())['model'], 'big-one')

    def test_install_refresh_uses_the_new_model_for_every_role_effort(self):
        (self.home / 'config.toml').write_bytes(tuning.tuned_config(self.home))
        cache = self.home / 'models_cache.json'
        models = json.loads(cache.read_text())
        models['models'][0]['priority'] = -1
        cache.write_text(json.dumps(models))
        result = installer.install(self.home, ROOT)
        self.assertFalse(result['dry_run'])
        self.assertEqual(tomllib.loads((self.home / 'config.toml').read_text())['model'], 'small-one')
        for role in ('code-reviewer', 'security-reviewer', 'planner'):
            with self.subTest(role=role):
                config = tomllib.loads((self.home / f'agents/council-{role}.toml').read_text())
                self.assertEqual(config['model_reasoning_effort'], 'medium')
        self.assertEqual(installer.verify(self.home)['integrity'], 'passed')

    def test_picks_reach_the_role(self):
        self.choose('[light]\nmodel = "small-one"\n[strategic]\nmodel = "big-one"\neffort = "high"\n')
        self.assertEqual(tuning.role_settings('doc-updater', agent('haiku'), self.home),
                         [('model', 'small-one'), ('model_reasoning_effort', 'low')])
        self.assertEqual(tuning.role_settings('planner', agent('opus'), self.home),
                         [('model', 'big-one'), ('model_reasoning_effort', 'high')])

    def test_config_gets_the_account_model_and_efforts_where_the_owner_set_none(self):
        config = tomllib.loads(tuning.tuned_config(self.home).decode())
        self.assertEqual((config['model'], config['model_reasoning_effort'], config['plan_mode_reasoning_effort']),
                         ('big-one', 'high', 'xhigh'))
        # An owner's own model stays, and the efforts follow what it offers.
        (self.home / 'config.toml').write_text('model = "small-one"\n')
        owner_bytes = (self.home / 'config.toml').read_bytes()
        config = tomllib.loads(tuning.tuned_config(self.home).decode())
        self.assertEqual((config['model'], config['model_reasoning_effort'], config['plan_mode_reasoning_effort']),
                         ('small-one', 'medium', 'medium'))
        # Reinstalling replaces the Council's lines instead of stacking them, and uninstall takes them all out.
        (self.home / 'config.toml').write_bytes(tuning.tuned_config(self.home))
        self.assertIsNone(tuning.tuned_config(self.home))
        self.assertEqual(tuning.untuned_config(self.home), owner_bytes)

    def test_bad_picks_stop_the_install(self):
        for text, reason in (('[deep]\nmodel = "not-on-this-plan"\n', 'model list'),
                             ('[light]\nmodel = "small-one"\neffort = "xhigh"\n', 'offers no'),
                             ('[huge]\nmodel = "big-one"\n', 'must be one of'),
                             ('[deep]\nmodel = 3\n', 'must be one of')):
            with self.subTest(text=text), self.assertRaisesRegex(ValueError, reason):
                self.choose(text)

    def test_unlisted_account_takes_picks_unchecked(self):
        (self.home / 'models_cache.json').unlink()
        self.assertEqual(self.choose('[deep]\nmodel = "anything"\n'), {'deep': {'model': 'anything'}})

    def test_effort_only_checks_the_inherited_model(self):
        (self.home / 'config.toml').write_text('model = "small-one"\n')
        with self.assertRaisesRegex(ValueError, 'offers no'):
            self.choose('[security]\neffort = "xhigh"\n')
        self.assertEqual(self.choose('[deep]\neffort = "medium"\n'), {'deep': {'effort': 'medium'}})

    def test_bad_effort_is_refused_without_a_model_cache(self):
        (self.home / 'models_cache.json').unlink()
        with self.assertRaisesRegex(ValueError, 'unknown effort'):
            self.choose('[deep]\neffort = "typo"\n')

    def test_model_only_steps_down_instead_of_refusing_the_default(self):
        self.choose('[security]\nmodel = "small-one"\n')
        self.assertEqual(tuning.role_settings('security-reviewer', agent('opus'), self.home),
                         [('model', 'small-one'), ('model_reasoning_effort', 'medium')])

    def test_known_model_without_a_compatible_effort_is_refused(self):
        with self.assertRaisesRegex(ValueError, 'compatible default effort'):
            self.choose('[deep]\nmodel = "hidden-one"\n')
        (self.home / tuning.CHOICES).unlink()
        (self.home / 'config.toml').write_text('model = "hidden-one"\n')
        with self.assertRaisesRegex(ValueError, 'compatible effort'):
            tuning.role_settings('code-reviewer', agent('opus'), self.home)

    def test_explicit_extended_effort_requires_model_support(self):
        cache = self.home / 'models_cache.json'
        models = json.loads(cache.read_text())
        models['models'][1]['supported_reasoning_levels'].append({'effort': 'ultra'})
        cache.write_text(json.dumps(models))
        self.choose('[deep]\neffort = "ultra"\n')
        self.assertEqual(tuning.role_settings('code-reviewer', agent('opus'), self.home),
                         [('model_reasoning_effort', 'ultra')])

    def test_invalid_override_refuses_install_without_changing_the_home(self):
        (self.home / 'config.toml').write_bytes(tuning.tuned_config(self.home))
        cache = self.home / 'models_cache.json'
        models = json.loads(cache.read_text())
        models['models'][0]['priority'] = -1
        cache.write_text(json.dumps(models))
        (self.home / tuning.CHOICES).write_text('[security]\neffort = "xhigh"\n')
        before = {p.relative_to(self.home): p.read_bytes() for p in self.home.rglob('*') if p.is_file()}
        with self.assertRaisesRegex(ValueError, 'offers no'):
            installer.install(self.home, ROOT)
        after = {p.relative_to(self.home): p.read_bytes() for p in self.home.rglob('*') if p.is_file()}
        self.assertEqual(after, before)


class ConfigTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.config = self.home / 'config.toml'

    def test_adds_only_what_the_owner_did_not_set(self):
        self.config.write_bytes(b'model = "mine"\n[mcp_servers.x]\nurl = "u"\n')
        tuned = tuning.tuned_config(self.home)
        self.assertEqual(tuned, tuning.COMPACT_LINE.encode() + b'model = "mine"\n[mcp_servers.x]\nurl = "u"\n')
        self.config.write_bytes(b'model_post_turn_compact_threshold_percent = 50\n')
        self.assertIsNone(tuning.tuned_config(self.home))

    def test_review_model_follows_the_deep_pick(self):
        (self.home / tuning.CHOICES).write_text('[deep]\nmodel = "first"\n')
        self.config.write_bytes(tuning.tuned_config(self.home))
        self.assertEqual(tomllib.loads(self.config.read_text())['review_model'], 'first')
        # A changed pick replaces the Council's line instead of leaving the old one.
        (self.home / tuning.CHOICES).write_text('[deep]\nmodel = "second"\n')
        self.config.write_bytes(tuning.tuned_config(self.home))
        self.assertEqual(tomllib.loads(self.config.read_text())['review_model'], 'second')
        (self.home / tuning.CHOICES).unlink()
        self.config.write_bytes(tuning.tuned_config(self.home))
        self.assertNotIn('review_model', tomllib.loads(self.config.read_text()))

    def test_owner_review_model_is_kept(self):
        (self.home / tuning.CHOICES).write_text('[deep]\nmodel = "pick"\n')
        self.config.write_bytes(b'review_model = "owner"\n')
        self.assertNotIn(b'"pick"', tuning.tuned_config(self.home))

    def test_uninstall_removes_only_council_lines(self):
        self.config.write_bytes(tuning.COMPACT_LINE.encode())
        self.assertEqual(tuning.untuned_config(self.home), b'')
        # Retuning a config that holds only the Council's line must not keep a second copy.
        self.assertIsNone(tuning.tuned_config(self.home))
        self.config.write_bytes(b'model_post_turn_compact_threshold_percent = 70\n')
        self.assertIsNone(tuning.untuned_config(self.home))

    def test_a_config_left_empty_is_removed(self):
        # Installing into an empty Codex home creates config.toml; uninstall must not leave an empty one behind.
        self.config.write_bytes(tuning.COMPACT_LINE.encode())
        self.assertEqual(tuning.write_config(self.home, tuning.untuned_config(self.home), False, None), 'removed')
        self.assertFalse(self.config.exists())

    def test_symlinked_config_is_left_alone(self):
        target = self.home / 'real.toml'
        target.write_bytes(b'')
        self.config.symlink_to(target)
        self.assertIn('symlink', tuning.write_config(self.home, b'x = 1\n', False, None))
        self.assertEqual(target.read_bytes(), b'')

    def test_edited_generated_values_survive_refresh_and_uninstall(self):
        examples = (('model_post_turn_compact_threshold_percent', 80, 55),
                    ('model', 'old-model', 'owner-model'),
                    ('model_reasoning_effort', 'high', 'medium'),
                    ('plan_mode_reasoning_effort', 'xhigh', 'high'),
                    ('review_model', 'old-review', 'owner-review'))
        for key, original, owner in examples:
            with self.subTest(key=key):
                generated = tuning._config_line(key, original, 'generated default')
                edited = generated.replace(f'{key} = {json.dumps(original)}', f'{key} = {json.dumps(owner)}', 1)
                body = '# owner comment\n[mcp_servers.x]\nurl = "https://example.test"\n'
                content = (edited + body).encode()
                self.config.write_bytes(content)
                refreshed = tuning.tuned_config(self.home)
                refreshed = content if refreshed is None else refreshed
                self.assertEqual(tomllib.loads(refreshed.decode())[key], owner)
                self.config.write_bytes(refreshed)
                uninstalled = tuning.untuned_config(self.home)
                self.assertEqual(refreshed if uninstalled is None else uninstalled, content)

    def test_legacy_edited_defaults_are_preserved(self):
        for content in (tuning.LEGACY_COMPACT_LINE.replace('= 80 ', '= 55 '),
                        'model = "owner-model"  # The Council: account model.\n'):
            with self.subTest(content=content):
                self.config.write_text(content)
                self.assertIsNone(tuning.untuned_config(self.home))
                refreshed = tuning.tuned_config(self.home)
                self.assertEqual(tomllib.loads((refreshed or content.encode()).decode()).items() >=
                                 tomllib.loads(content).items(), True)

    def test_exact_legacy_compaction_line_can_be_upgraded_and_removed(self):
        self.config.write_text(tuning.LEGACY_COMPACT_LINE)
        self.assertEqual(tuning.untuned_config(self.home), b'')
        self.assertEqual(tuning.tuned_config(self.home), tuning.COMPACT_LINE.encode())

    def test_windows_newlines_remove_only_unchanged_generated_values(self):
        for ending in ('\n', '\r\n'):
            with self.subTest(ending=repr(ending)):
                generated = tuning._config_line('model', 'retired', 'account model').replace('\n', ending)
                owner = ('# owner comment\n[table]\nmodel = "kept"\n').replace('\n', ending).encode()
                self.config.write_bytes(generated.encode() + owner)
                self.assertEqual(tuning.untuned_config(self.home), owner)
                refreshed = tuning.tuned_config(self.home)
                self.assertIsNotNone(refreshed)
                self.assertEqual(tomllib.loads(refreshed.decode())['table']['model'], 'kept')
                self.assertTrue(refreshed.endswith(owner))
                edited = generated.replace('"retired"', '"owner"').encode() + owner
                self.config.write_bytes(edited)
                self.assertIsNone(tuning.untuned_config(self.home))
                self.config.write_bytes(tuning.LEGACY_COMPACT_LINE.replace('\n', ending).encode())
                self.assertEqual(tuning.untuned_config(self.home), b'')
                self.assertEqual(tuning.tuned_config(self.home), tuning.COMPACT_LINE.encode())

    def test_uninstall_preserves_council_like_comments_inside_tables(self):
        content = '[table]\n' + tuning._config_line('model', 'mine', 'not a top-level Council default')
        self.config.write_text(content)
        self.assertIsNone(tuning.untuned_config(self.home))


class InstalledPickTests(unittest.TestCase):
    def test_install_writes_picks_and_uninstall_restores_config(self):
        with tempfile.TemporaryDirectory() as temp:
            home = Path(temp)
            (home / 'config.toml').write_bytes(b'model = "mine"\n')
            (home / tuning.CHOICES).write_text('[deep]\nmodel = "strong"\n')
            result = installer.install(home, ROOT)
            self.assertEqual(result['config'], 'updated')
            reviewer = tomllib.loads((home / 'agents/council-code-reviewer.toml').read_text())
            self.assertEqual((reviewer['model'], reviewer['model_reasoning_effort']), ('strong', 'high'))
            self.assertEqual(tomllib.loads((home / 'config.toml').read_text())['review_model'], 'strong')
            installer.verify(home)
            installer.uninstall(home)
            self.assertEqual((home / 'config.toml').read_bytes(), b'model = "mine"\n')


if __name__ == '__main__':
    unittest.main()
