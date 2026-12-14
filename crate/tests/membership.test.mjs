import test from 'node:test'
import assert from 'node:assert/strict'
import {isMember,linkContact,membershipIndex} from '../src/membership.ts'
import {combine} from '../src/searchCache.ts'
import {checkedPeople} from '../src/discovery.ts'

const web={id:'web',name:'Alex Example',role:'Designer',location:'Berkeley, CA',network:false,evidence:[]}
const contact={...web,id:'saved',network:true,email:'private@example.org'}

test('membership is independent of whether the result is new',()=>{
 assert.equal(isMember({...web,resultMark:'new'}),false)
 assert.equal(isMember({...contact,resultMark:'new'}),true)
 assert.equal(isMember({...web,inNetwork:true}),true)
 assert.equal(isMember({...web,networkId:'saved'}),true)
})

test('a unique contact match links a public row without copying private data',()=>{
 const resolve=membershipIndex([contact])
 const linked=resolve(web)
 assert.deepEqual(linked,{...web,inNetwork:true,networkId:contact.id})
 assert.equal(resolve({...web,location:'Boston, MA'}).networkId,undefined)
 assert.equal(membershipIndex([contact,{...contact,id:'other'}])(web),web)
})

test('a manual save survives repeat searches and source checks',()=>{
 const linked=linkContact(web,web,contact)
 const rows=combine([{...web,id:'fresh'}],[linked])
 const [checked]=checkedPeople(rows,[{id:0,status:'confirmed',evidence:[]}])
 assert.equal(rows.length,1)
 assert.equal(checked.networkId,contact.id)
 assert.equal(isMember(checked),true)
 assert.equal(checked.email,undefined)
 const namesake={...web,id:'different',role:'Engineer'}
 assert.equal(linkContact(namesake,web,contact),namesake)
})
