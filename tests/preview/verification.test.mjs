// Field-level acceptance checks. All names and contact details are synthetic.
import test from 'node:test'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const root=resolve(process.env.LIONET_PREVIEW_DIR || 'crate')
const {clean}=await import(pathToFileURL(resolve(root,'api/people.mjs')))
const person={name:'Ada Sample'}
const url='https://example.org/staff'
const identity={url,quote:person.name}
const fact=(field,value,quote)=>({field,value,quote,url})
function contacts(...facts){
  const {profile}=clean('profile',{identity,facts},1,[person])
  return profile.facts.filter(f=>['email','phone'].includes(f.field)).map(f=>f.value)
}

test('valid contact details preserve spelling, formatting, and first occurrence',()=>{
  const email=fact('email','ada@example.org','Ada Sample <ada@example.org>')
  const phone=fact('phone','+1 617 555 0101','Ada Sample office +1 617 555 0101')
  assert.deepEqual(contacts(email,phone,email,phone),[email.value,phone.value])
})

test('a phone number missing its last digit fails even when the prefix occurs verbatim',()=>{
  assert.deepEqual(contacts(fact('phone','617555010','Ada Sample office 6175550101')),[])
})

test('a similarly spelled email address cannot supply evidence for the requested mailbox',()=>{
  for(const quote of ['a.ada@example.org','ada@example.org.uk','ada+sales@example.org']){
    assert.deepEqual(contacts(fact('email','ada@example.org',quote)),[])
  }
})

test('a quote explicitly assigning contact details to another staff member is insufficient',()=>{
  assert.deepEqual(contacts(fact('email','bea@example.org','Bea Example, email bea@example.org'),
    fact('phone','6175550102','Bea Example, office 6175550102')),[])
})

test('a different name in the only source cannot confirm a candidate',()=>{
  const item={id:0,status:'confirmed',evidence:[fact('name','Bea Example','Bea Example works in Boston')]}
  const {items}=clean('check',{items:[item]},1,[person])
  assert.notEqual(items[0]?.status,'confirmed')
})

test('an excerpt with a malformed source URL cannot support discovery',()=>{
  const evidence=[{...identity,field:'name',url:'https://'}]
  assert.deepEqual(clean('search',{people:[{...person,evidence}]},0).people,[])
})
