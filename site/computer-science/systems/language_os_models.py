#!/usr/bin/env python3
"""Original deterministic OS/compiler teaching models; Python standard library only."""
import argparse
from collections import Counter
import itertools
import json
import re


def counter_trace(schedule):
    memory, positions = 0, {'A': 0, 'B': 0}
    registers = {'A': None, 'B': None}
    rows = []
    if Counter(schedule) != {'A': 3, 'B': 3}:
        raise ValueError('schedule must contain exactly three A and three B steps')
    for thread in schedule:
        operation = ('load', 'add', 'store')[positions[thread]]
        before = memory
        if operation == 'load':
            registers[thread] = memory
        elif operation == 'add':
            registers[thread] += 1
        else:
            memory = registers[thread]
        positions[thread] += 1
        rows.append({'thread': thread, 'operation': operation, 'memory_before': before,
                     'memory_after': memory, 'private_values': dict(registers)})
    return {'schedule': ''.join(schedule), 'trace': rows, 'final_counter': memory}


def lost_update():
    outcomes = Counter()
    for positions_a in itertools.combinations(range(6), 3):
        schedule = ['A' if i in positions_a else 'B' for i in range(6)]
        outcomes[counter_trace(schedule)['final_counter']] += 1
    return {
        'model': 'two sequentially-consistent abstract threads, three steps per increment',
        'assumptions': [
            'load/store are individually atomic; add changes a thread-private value',
            'the scheduler interleaves steps while preserving each thread\'s program order',
            'serialized critical sections allow AAABBB or BBBAAA only',
            'this does not create host threads or demonstrate a language data race',
            'enumerated history counts are not scheduler probabilities or performance measurements',
        ],
        'lost_update': counter_trace('ABABAB'),
        'serialized_critical_sections': counter_trace('AAABBB'),
        'all_unlocked_interleavings': {'count': sum(outcomes.values()),
                                      'final_value_to_history_count': dict(sorted(outcomes.items()))},
    }


def tokenize(source):
    tokens, position = [], 0
    punctuation = {'+': 'PLUS', '*': 'STAR', '(': 'LPAREN', ')': 'RPAREN'}
    while position < len(source):
        if source[position].isspace():
            position += 1
            continue
        match = re.match(r'[0-9]+', source[position:])
        if match:
            text = match.group()
            tokens.append({'kind': 'INT', 'text': text, 'position': position, 'value': int(text)})
            position += len(text)
        elif source[position] in punctuation:
            tokens.append({'kind': punctuation[source[position]], 'text': source[position],
                           'position': position})
            position += 1
        else:
            raise ValueError(f'lexical error at position {position}: {source[position]!r}')
    tokens.append({'kind': 'EOF', 'text': '', 'position': len(source)})
    return tokens


class Parser:
    def __init__(self, tokens):
        self.tokens, self.position = tokens, 0

    def take(self, kind):
        token = self.tokens[self.position]
        if token['kind'] != kind:
            raise ValueError(f"syntax error at position {token['position']}: expected {kind}, got {token['kind']}")
        self.position += 1
        return token

    def expression(self):
        result = self.term()
        while self.tokens[self.position]['kind'] == 'PLUS':
            self.take('PLUS')
            result = {'kind': 'add', 'left': result, 'right': self.term()}
        return result

    def term(self):
        result = self.factor()
        while self.tokens[self.position]['kind'] == 'STAR':
            self.take('STAR')
            result = {'kind': 'mul', 'left': result, 'right': self.factor()}
        return result

    def factor(self):
        if self.tokens[self.position]['kind'] == 'INT':
            return {'kind': 'int', 'value': self.take('INT')['value']}
        if self.tokens[self.position]['kind'] == 'LPAREN':
            self.take('LPAREN')
            result = self.expression()
            self.take('RPAREN')
            return result
        token = self.tokens[self.position]
        raise ValueError(f"syntax error at position {token['position']}: expected INT or LPAREN, got {token['kind']}")

    def parse(self):
        result = self.expression()
        self.take('EOF')
        return result


def expression_pipeline(source):
    tokens = tokenize(source)
    tree = Parser(tokens).parse()
    instructions, values = [], {}

    def generate(node):
        if node['kind'] == 'int':
            return node['value']
        left, right = generate(node['left']), generate(node['right'])
        target = f't{len(instructions)}'
        instructions.append({'target': target, 'op': node['kind'], 'left': left, 'right': right})
        return target

    output = generate(tree)
    for instruction in instructions:
        left, right = instruction['left'], instruction['right']
        left = values[left] if isinstance(left, str) else left
        right = values[right] if isinstance(right, str) else right
        values[instruction['target']] = left + right if instruction['op'] == 'add' else left * right
    return {'model': 'integer expression teaching front-end', 'source': source,
            'grammar': ['expr := term (PLUS term)*', 'term := factor (STAR factor)*',
                        'factor := INT | LPAREN expr RPAREN'],
            'tokens': tokens, 'ast': tree, 'ir': instructions, 'result_operand': output,
            'result': values[output] if isinstance(output, str) else output,
            'assumptions': ['nonnegative decimal integer literals, +, *, parentheses, whitespace only',
                            'multiplication has higher precedence; both operations are left associative',
                            'no constant folding: this IR makes evaluation dependencies visible',
                            'unbounded integer model; no variables, type checker, machine-code generator or JIT']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    sub.add_parser('lost-update')
    expr = sub.add_parser('expression')
    expr.add_argument('source', nargs='?', default='2+3*4')
    arguments = parser.parse_args()
    try:
        result = lost_update() if arguments.command == 'lost-update' else expression_pipeline(arguments.source)
    except (ValueError, RecursionError) as exc:
        parser.error(str(exc))
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
