#!/usr/bin/env python3
"""Exclusive external receipt publication through verified POSIX directory handles."""
import json
import os
import secrets
import stat
import sys


def require_capabilities():
    if sys.version_info < (3, 11) or os.name != 'posix' or os.link not in os.supports_follow_symlinks or not all(
        operation in os.supports_dir_fd for operation in (os.open, os.stat, os.link, os.unlink)
    ) or not hasattr(os, 'O_NOFOLLOW') or not hasattr(os, 'O_DIRECTORY'):
        raise ValueError('receipt publication requires Python 3.11+ with POSIX dir_fd, O_NOFOLLOW and O_DIRECTORY')


def sensitive(file):
    if any(part == '.env' or part.startswith('.env.') for part in file.split(os.sep)):
        raise ValueError('sensitive file paths are forbidden')


def identity(status):
    return [status.st_dev, status.st_ino]


def walk(parent, expected=None):
    """Walk from root without following symlinks, retaining only the final FD."""
    descriptor = os.open(os.sep, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    chain = [identity(os.fstat(descriptor))]
    try:
        for component in parent.split(os.sep):
            if not component:
                continue
            child = os.open(component, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=descriptor)
            os.close(descriptor)
            descriptor = child
            chain.append(identity(os.fstat(descriptor)))
        if expected is not None and chain != expected:
            raise ValueError('receipt directory identity changed')
        return descriptor, chain
    except BaseException:
        os.close(descriptor)
        raise


def absent(descriptor, name):
    try:
        os.stat(name, dir_fd=descriptor, follow_symlinks=False)
    except FileNotFoundError:
        return
    raise ValueError('EEXIST: receipt path already exists')


def prepare(repo, file):
    sensitive(file)
    absolute = os.path.abspath(file)
    parent = os.path.realpath(os.path.dirname(absolute), strict=True)
    sensitive(parent)
    repo = os.path.realpath(repo, strict=True)
    resolved = os.path.join(parent, os.path.basename(absolute))
    if os.path.commonpath((repo, resolved)) == repo:
        raise ValueError('receipt path must be outside the product repository')
    descriptor, chain = walk(parent)
    try:
        absent(descriptor, os.path.basename(resolved))
        return dict(repo=repo, path=resolved, requested=absolute, chain=chain)
    finally:
        os.close(descriptor)


def verify(binding):
    # Canonical path and every ancestor must still identify the original directories.
    requested = binding['requested']
    if os.path.join(os.path.realpath(os.path.dirname(requested), strict=True), os.path.basename(requested)) != binding['path']:
        raise ValueError('receipt requested path changed')
    if os.path.realpath(binding['repo'], strict=True) != binding['repo']:
        raise ValueError('product repository path changed')
    descriptor, _ = walk(os.path.dirname(binding['path']), binding['chain'])
    if os.path.commonpath((binding['repo'], binding['path'])) == binding['repo']:
        os.close(descriptor)
        raise ValueError('receipt path must be outside the product repository')
    return descriptor


def publish(binding, content):
    descriptor = verify(binding)
    name = os.path.basename(binding['path'])
    temporary = '.clowder-receipt-' + secrets.token_hex(16)
    published = False
    inode = None
    try:
        absent(descriptor, name)
        fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=descriptor)
        with os.fdopen(fd, 'wb') as output:
            output.write(content.encode('utf-8'))
            output.flush()
            os.fsync(output.fileno())
            inode = identity(os.fstat(output.fileno()))
        checked = verify(binding)
        os.close(checked)
        # linkat semantics reject every occupied leaf, including directories and symlinks.
        os.link(temporary, name, src_dir_fd=descriptor, dst_dir_fd=descriptor, follow_symlinks=False)
        published = True
        os.unlink(temporary, dir_fd=descriptor)
        os.fsync(descriptor)
        final = os.stat(name, dir_fd=descriptor, follow_symlinks=False)
        if not stat.S_ISREG(final.st_mode) or identity(final) != inode or final.st_nlink != 1:
            raise ValueError('published receipt identity changed')
        checked = verify(binding)
        try:
            visible = os.stat(name, dir_fd=checked, follow_symlinks=False)
            if not stat.S_ISREG(visible.st_mode) or identity(visible) != inode or visible.st_nlink != 1:
                raise ValueError('receipt is no longer the intended regular file')
        finally:
            os.close(checked)
    except BaseException:
        if published:
            try:
                if identity(os.stat(name, dir_fd=descriptor, follow_symlinks=False)) == inode:
                    os.unlink(name, dir_fd=descriptor)
                    os.fsync(descriptor)
            except FileNotFoundError:
                pass
        raise
    finally:
        try:
            os.unlink(temporary, dir_fd=descriptor)
        except FileNotFoundError:
            pass
        os.close(descriptor)


def main():
    require_capabilities()
    if len(sys.argv) == 2 and sys.argv[1] == '--check':
        return
    if len(sys.argv) == 4 and sys.argv[1] == 'prepare':
        print(json.dumps(prepare(sys.argv[2], sys.argv[3])))
        return
    if len(sys.argv) == 4 and sys.argv[1] == 'publish-binding':
        sensitive(sys.argv[3])
        with open(sys.argv[3], encoding='utf-8') as source:
            publish(json.loads(sys.argv[2]), source.read())
        return
    request = json.load(sys.stdin)
    if request['operation'] == 'prepare':
        print(json.dumps(prepare(request['repo'], request['path'])))
    elif request['operation'] == 'publish':
        publish(request['binding'], request['content'])
        print('{}')
    else:
        raise ValueError('unknown receipt operation')


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        # Diagnostics contain filesystem failures only, never receipt contents.
        print('clowder: receipt publication: ' + str(error), file=sys.stderr)
        sys.exit(1)
