"""Independent publication checks at the actual final-link boundary, with disposable paths."""
import importlib.util
import json
import os
from pathlib import Path
import stat
import sys
import tempfile

sys.dont_write_bytecode = True
root = Path(sys.argv[1] if len(sys.argv) > 1 else os.getcwd())
spec = importlib.util.spec_from_file_location('clowder_receipt', root / 'scripts/receipt-publication.py')
publisher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(publisher)
publisher.require_capabilities()
results = []
for case in ['parent-replaced-after-link', 'leaf-replaced-after-link', 'extra-link-after-link', 'stable-outside-alias']:
    with tempfile.TemporaryDirectory(prefix='clowder-tester-boundary-') as temporary:
        directory = Path(temporary)
        repo = directory / 'consumer'
        outside = directory / 'outside'
        inside = repo / 'sink'
        inside.mkdir(parents=True)
        outside.mkdir()
        leaf = outside / 'receipt.json'
        requested = leaf
        if case == 'stable-outside-alias':
            alias = directory / 'alias'
            alias.symlink_to(outside, target_is_directory=True)
            requested = alias / leaf.name
        binding = publisher.prepare(str(repo), str(requested))
        original_link = os.link
        injected = False
        def observed_link(source, destination, **kwargs):
            global injected
            original_link(source, destination, **kwargs)
            if destination != leaf.name or injected:
                return
            injected = True
            if case == 'parent-replaced-after-link':
                outside.rename(directory / 'outside-original')
                outside.symlink_to(inside, target_is_directory=True)
            elif case == 'leaf-replaced-after-link':
                leaf.unlink()
                leaf.write_text('competing writer content')
            elif case == 'extra-link-after-link':
                original_link(leaf, outside / 'competing-alias')
        os.link = observed_link
        error = None
        try:
            publisher.publish(binding, '{"result":"passed","text":"á"}\n')
        except Exception as failure:
            error = str(failure)
        finally:
            os.link = original_link
        if case == 'stable-outside-alias':
            assert error is None, error
            assert json.loads(requested.read_text())['text'] == 'á'
            status = leaf.lstat()
            assert stat.S_ISREG(status.st_mode) and status.st_nlink == 1
            assert stat.S_IMODE(status.st_mode) == 0o600
        else:
            assert error is not None, 'unsafe publication incorrectly succeeded'
        if case == 'parent-replaced-after-link':
            assert not (inside / leaf.name).exists()
            assert not (directory / 'outside-original' / leaf.name).exists()
            assert not list((directory / 'outside-original').glob('.clowder-receipt-*'))
        elif case == 'leaf-replaced-after-link':
            assert leaf.read_text() == 'competing writer content'
            assert not list(outside.glob('.clowder-receipt-*'))
        elif case == 'extra-link-after-link':
            assert not leaf.exists()
            assert (outside / 'competing-alias').exists()
        results.append({'case': case, 'result': 'passed', 'publicationRejected': error is not None})
print(json.dumps(results))
