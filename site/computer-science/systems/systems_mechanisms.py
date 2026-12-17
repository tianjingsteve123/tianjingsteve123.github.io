#!/usr/bin/env python3
"""Original teaching models; not native x86 execution or university-lab solutions."""
import argparse
import json
from pathlib import Path
import sqlite3
import tempfile


def isa_trace(a=7, b=5):
    mask=(1<<64)-1
    registers={'rdi':a & mask,'rsi':b & mask,'rax':0,'rsp':4096}
    memory={4096:4194592,36:999}  # Return address plus a cell LEA must not read.
    before=dict(memory)
    trace=[]
    def snap(instruction):
        trace.append({'instruction':instruction,'rax':registers['rax'],'rsp':registers['rsp']})
    registers['rax']=registers['rdi'];snap('movq %rdi, %rax')
    registers['rax']=(registers['rax']+registers['rsi']) & mask;snap('addq %rsi, %rax')
    registers['rax']=(registers['rax']+2*registers['rax']) & mask;snap('leaq (%rax,%rax,2), %rax')
    returned_to=memory[registers['rsp']];registers['rsp']+=8;snap('ret')
    assert memory==before and registers['rax']==3*(a+b) & mask
    return {'model':'restricted x86-64 register semantics; no binary execution, cache, or timing',
            'inputs':{'a':a,'b':b},'trace':trace,'return_value_bits':registers['rax'],
            'return_address':returned_to,'memory_36':memory[36],'memory_unchanged':memory==before}


def rpc_trace():
    with tempfile.TemporaryDirectory(prefix='rpc-teaching-') as directory:
        path=Path(directory)/'server.sqlite'
        db=sqlite3.connect(path)
        db.executescript('CREATE TABLE account(balance INTEGER); INSERT INTO account VALUES(100); CREATE TABLE receipts(request_id TEXT PRIMARY KEY, amount INTEGER, result INTEGER);')
        def charge(ident,amount):
            db.execute('BEGIN IMMEDIATE')
            prior=db.execute('SELECT amount,result FROM receipts WHERE request_id=?',(ident,)).fetchone()
            if prior:
                db.rollback()
                if prior[0]!=amount:return {'kind':'ID_CONFLICT','result':None}
                return {'kind':'CACHED','result':prior[1]}
            db.execute('UPDATE account SET balance=balance-?',(amount,))
            result=db.execute('SELECT balance FROM account').fetchone()[0]
            db.execute('INSERT INTO receipts VALUES(?,?,?)',(ident,amount,result))
            db.commit()
            return {'kind':'EXECUTED','result':result}
        first=charge('client-A:7',10)  # Drop this reply in the teaching trace.
        db.close()                  # Clean reconnect approximates loss of process memory, not power failure.
        db=sqlite3.connect(path)
        retry=charge('client-A:7',10)
        conflict=charge('client-A:7',20)
        balance=db.execute('SELECT balance FROM account').fetchone()[0]
        assert first=={'kind':'EXECUTED','result':90} and retry=={'kind':'CACHED','result':90}
        assert balance==90 and conflict['kind']=='ID_CONFLICT'
        db.execute('DELETE FROM receipts');db.commit()  # Fault: forget old IDs while business state survives.
        after_prune=charge('client-A:7',10)
        assert after_prune['result']==80
        db.close()
    naive=100
    for _ in range(2):naive-=10
    assert naive==80
    return {'model':'deterministic lost-reply scenario using a real local SQLite transaction; no network fault injection',
            'request_id':'client-A:7','naive_balance_after_two_deliveries':naive,
            'first_reply_dropped':first,'retry_after_reconnect':retry,'different_payload_same_id':conflict,
            'atomic_dedup_balance':balance,'after_forgetting_receipt_and_retrying':after_prune,
            'invariant':'Within retained IDs, same ID and amount changes balance at most once; balance and receipt commit atomically.'}


def cache_trace():
    addresses=[0,8,0,8,0,8]
    def simulate(sets,ways):
        lines=[[] for _ in range(sets)];history=[]
        for address in addresses:
            block=address//4;index=block%sets;tag=block//sets
            hit=tag in lines[index]
            if hit:lines[index].remove(tag)
            elif len(lines[index])==ways:lines[index].pop(0)
            lines[index].append(tag)
            history.append({'address':address,'set':index,'tag':tag,'hit':hit})
        return {'trace':history,'hits':sum(x['hit'] for x in history),'misses':sum(not x['hit'] for x in history)}
    direct=simulate(2,1);assoc=simulate(1,2)
    assert direct['misses']==6 and assoc['misses']==2
    return {'capacity_bytes':8,'line_bytes':4,'direct':direct,'two_way':assoc,'scope':'LRU single-level teaching cache; no prefetch, writes, or cycle estimates'}


def vm_trace():
    va=0x12345;page_size=4096;vpn,offset=divmod(va,page_size);ppn=0xab
    physical=ppn*page_size+offset
    assert (vpn,offset,physical)==(18,837,0xab345)
    return {'va':hex(va),'vpn':vpn,'offset':offset,'ppn':ppn,'pa':hex(physical),
            'cases':['TLB miss + present PTE => page-table lookup, no mandatory page fault',
                     'non-present PTE => page fault; recovery may load a page or zero-fill',
                     'write to read-only PTE => protection fault even if cached']}


def distributed_checks():
    # Events: A local, A sends m, B local, B receives m, B sends n, C receives n.
    clocks={'A':0,'B':0,'C':0};history=[]
    def event(node,received=None):
        clocks[node]=max(clocks[node],received or 0)+1;history.append((node,clocks[node]));return clocks[node]
    event('A');m=event('A');event('B');event('B',m);n=event('B');event('C',n)
    assert history==[('A',1),('A',2),('B',1),('B',3),('B',4),('C',5)]
    replicas={'A':(1,9),'B':(0,0),'C':(0,0)}
    read1=max(replicas[n] for n in ['A','B'])[1]
    read2=max(replicas[n] for n in ['B','C'])[1]
    assert (read1,read2)==(9,0)
    return {'lamport_trace':history,'quorum_counterexample':{'N':3,'R':2,'W':2,'write_pending':True,'read1':read1,'later_read2':read2,'linearizable':False},
            'two_pc':{'P':'PREPARED','Q':'PREPARED','coordinator':'unreachable','safe_unilateral_commit':False,'safe_unilateral_abort':False}}


def all_checks():
    return {'CS09':isa_trace(),'CS44':rpc_trace(),'cache':cache_trace(),'vm':vm_trace(),'distributed':distributed_checks()}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('lesson',choices=['CS09','CS44','all'])
    parser.add_argument('--a',type=int,default=7);parser.add_argument('--b',type=int,default=5)
    args=parser.parse_args()
    result=isa_trace(args.a,args.b) if args.lesson=='CS09' else rpc_trace() if args.lesson=='CS44' else all_checks()
    print(json.dumps(result,ensure_ascii=False,indent=2))
