#!/usr/bin/env python3
"""Original CS01–CS08 experiments. Python stdlib; C experiments require local clang/cc."""
import argparse
import dis
import json
import math
from pathlib import Path
import platform
import shutil
import struct
import subprocess
import sys
import tempfile

C_PROGRAMS = {
    'CS02': '''#include <stdio.h>
int main(void) {
    int a = 5, b = 2;
    printf("int division: %d\\n", a / b);
    printf("floating division: %.1f\\n", (double)a / b);
    printf("sizeof(int): %zu bytes\\n", sizeof(int));
    printf("sizeof(void*): %zu bytes\\n", sizeof(void*));
    return 0;
}
''',
    'CS03': '''#include <stdio.h>
int main(void) {
    int x = 7;
    int *p = &x;
    int copy = x;
    *p = 12;
    printf("x=%d, *p=%d, copy=%d\\n", x, *p, copy);
    printf("p == &x: %s\\n", p == &x ? "true" : "false");
    printf("sizeof(*p)=%zu, sizeof(p)=%zu\\n", sizeof(*p), sizeof(p));
    return 0;
}
''',
    'CS04': '''#include <stdio.h>
int add(int a, int b) { return a + b; }
int main(void) { printf("add(7, 5)=%d\\n", add(7, 5)); return 0; }
''',
    'CS07': '''#include <stdio.h>
#include <limits.h>
int main(void) {
    unsigned int u = UINT_MAX;
    printf("UINT_MAX=%u\\n", UINT_MAX);
    printf("UINT_MAX + 1u=%u\\n", u + 1u);
    printf("-1 < 1u: %s\\n", (-1 < 1u) ? "true" : "false");
    return 0;
}
'''
}


def run_c(unit):
    compiler = shutil.which('clang') or shutil.which('cc')
    if not compiler:
        raise RuntimeError('未找到 C 编译器；可先阅读 --source 并手算。本实验不会安装工具。')
    with tempfile.TemporaryDirectory(prefix='computer-systems-lab-') as tmp:
        path = Path(tmp)
        src = path / 'lesson.c'
        out = path / 'lesson'
        src.write_text(C_PROGRAMS[unit])
        version = subprocess.run([compiler, '--version'], capture_output=True, text=True, check=True).stdout.splitlines()[0]
        print('Compiler:', version)
        args = [compiler, '-std=c11', '-Wall', '-Wextra', '-O0', str(src), '-o', str(out)]
        result = subprocess.run(args, capture_output=True, text=True)
        if result.returncode:
            raise RuntimeError(result.stderr.strip())
        if result.stderr:
            print('Compiler diagnostics:', result.stderr.strip())
        subprocess.run([str(out)], check=True)
        if unit == 'CS04':
            preprocessed = subprocess.run([compiler, '-E', str(src)], capture_output=True, text=True, check=True).stdout
            assembly = subprocess.run([compiler, '-O0', '-S', str(src), '-o', '-'], capture_output=True, text=True, check=True).stdout
            print('After preprocessing: #include has been expanded; output line count =', len(preprocessed.splitlines()))
            print('Native assembly excerpt (not necessarily x86-64):')
            print('\n'.join(assembly.splitlines()[:32]))
            print('Temporary build artifacts are removed after this run.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('unit', choices=[f'CS{i:02}' for i in range(1, 9)])
    parser.add_argument('--source', action='store_true', help='Print the C program or this Python source without running it')
    args = parser.parse_args()
    if args.source:
        print(C_PROGRAMS.get(args.unit, Path(__file__).read_text()))
        return
    print('Environment:', platform.system(), platform.machine(), 'Python', platform.python_version(), flush=True)
    if args.unit in C_PROGRAMS:
        run_c(args.unit)
    elif args.unit == 'CS01':
        def add(a, b):
            return a + b
        print('add(2,3) =', add(2, 3))
        print('UTF-8 bytes for "5\\n" =', list('5\n'.encode('utf-8')))
        print('CPython bytecode, not CPU machine instructions:')
        dis.dis(add)
    elif args.unit == 'CS05':
        value = 0x12345678
        print('value =', hex(value))
        print('little-endian bytes =', struct.pack('<I', value).hex(' '))
        print('big-endian bytes =', struct.pack('>I', value).hex(' '))
        print('low byte =', hex(value & 0xff))
        print('second byte =', hex((value >> 8) & 0xff))
    elif args.unit == 'CS06':
        for a, b in [(127, 1), (255, 1), (128, 128)]:
            raw = (a + b) & 255
            signed = raw - 256 if raw & 128 else raw
            sa, sb = (a - 256 if a & 128 else a), (b - 256 if b & 128 else b)
            print(json.dumps({'a_bits': format(a, '08b'), 'b_bits': format(b, '08b'),
                'result_bits': format(raw, '08b'), 'unsigned_result': raw, 'signed_result': signed,
                'carry': a + b > 255, 'signed_overflow': not -128 <= sa + sb <= 127}))
        print('This is a fixed-width bit model, not C signed-overflow semantics.')
    elif args.unit == 'CS08':
        x = 0.1 + 0.2
        print('0.1 + 0.2 =', repr(x))
        print('equal to 0.3 =', x == 0.3)
        print('isclose =', math.isclose(x, 0.3, rel_tol=1e-12, abs_tol=0.0))
        print('(1e16 + -1e16) + 1.0 =', (1e16 + -1e16) + 1.0)
        print('1e16 + (-1e16 + 1.0) =', 1e16 + (-1e16 + 1.0))
        print('Python float:', sys.float_info)
        print('Check your environment; observed precision is not a universal claim about all numeric formats.')


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, subprocess.SubprocessError) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
