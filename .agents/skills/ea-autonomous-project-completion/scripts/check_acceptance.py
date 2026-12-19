#!/usr/bin/env python3
"""Offline ledger consistency check, not a project test or evidence authenticator."""
import json
import sys
from pathlib import Path


def check(d):
    errors = []
    def nonempty(v): return isinstance(v, str) and bool(v.strip())
    if not isinstance(d, dict): return ['Ledger must be an object']
    for field in ('objective', 'candidate'):
        if not nonempty(d.get(field)): errors.append(f'Missing {field}')
    verdict = d.get('verdict')
    if verdict not in ('COMPLETE', 'NOT COMPLETE', 'BLOCKED'): errors.append('Invalid verdict')
    req = d.get('required_gates')
    if not isinstance(req, list) or not req or not all(nonempty(x) for x in req):
        errors.append('required_gates must be a nonempty string list'); req = []
    elif len(req) != len(set(req)): errors.append('Duplicate required gate')
    gates = d.get('gates')
    if not isinstance(gates, list): return errors + ['gates must be a list']
    found = {}
    for g in gates:
        if not isinstance(g, dict) or not nonempty(g.get('id')):
            errors.append('Gate missing id'); continue
        key = g['id']; status = g.get('status')
        if key in found: errors.append(f'{key}: duplicate gate')
        found[key] = status
        if status not in ('PASS', 'FAIL', 'UNVERIFIED', 'BLOCKED'): errors.append(f'{key}: invalid status')
        if g.get('candidate') != d.get('candidate'): errors.append(f'{key}: candidate mismatch')
        if not nonempty(g.get('environment')): errors.append(f'{key}: environment missing')
        if status == 'PASS':
            e = g.get('evidence')
            if not isinstance(e, list) or not e or not all(nonempty(x) for x in e): errors.append(f'{key}: PASS lacks evidence')
        else:
            if not nonempty(g.get('reason')): errors.append(f'{key}: reason missing')
            if status == 'BLOCKED' and not nonempty(g.get('next_action')): errors.append(f'{key}: next action missing')
    for key in req:
        if key not in found: errors.append(f'{key}: required gate missing')
    if verdict == 'COMPLETE' and any(found.get(k) != 'PASS' for k in req): errors.append('False COMPLETE: required gates not all PASS')
    if verdict == 'BLOCKED' and not any(found.get(k) == 'BLOCKED' for k in req): errors.append('BLOCKED verdict lacks mandatory blocked gate')
    return errors


def main():
    if len(sys.argv) != 2:
        print('Usage: check_acceptance.py ledger.json', file=sys.stderr); return 2
    try: errors = check(json.loads(Path(sys.argv[1]).read_text(encoding='utf-8-sig')))
    except (OSError, ValueError) as exc:
        print(f'Invalid ledger: {exc}', file=sys.stderr); return 2
    if errors:
        print('\n'.join(errors)); return 1
    print('LEDGER CONSISTENT (does not certify project or evidence)'); return 0

if __name__ == '__main__': sys.exit(main())
