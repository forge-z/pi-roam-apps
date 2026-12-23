// Fixed isolated-world function. Never interpolate credentials into script source.
// Only the reviewed top-level HTTPS document and a single unambiguous same-origin POST form.
export const FILL = `function(expected,user,pass){
 if(window.top!==window||!isSecureContext||location.href!==expected||location.protocol!=='https:')return false;
 const visible=el=>el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&el.getClientRects().length>0&&!el.disabled&&!el.readOnly;
 const passwords=[...document.querySelectorAll('input[type=password]')].filter(visible);
 if(passwords.length!==1)return false;
 const field=passwords[0],form=field.form;
 if(!form||field.autocomplete==='new-password'||form.method.toLowerCase()!=='post'||new URL(form.action).origin!==location.origin||form.querySelector('[formaction],[formmethod]'))return false;
 const users=[...form.querySelectorAll('input')].filter(el=>el.form===form&&['email','text'].includes(el.type)&&visible(el));
 if(users.length!==1||users[0].autocomplete==='one-time-code')return false;
 const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
 set.call(users[0],user);set.call(field,pass);
 for(const el of [users[0],field])el.dispatchEvent(new Event('input',{bubbles:true}));
 return true;
}`;

// Isolated world only. Do not put credentials in the DOM, submit a page-controlled
// form, follow a 307/308 with the POST body or read response content into tools.
export const SIGN_IN = `async function(expected,approved,user,pass){
 if(window.top!==window||!isSecureContext||location.href!==expected||location.protocol!=='https:'||location.search||location.hash)return false;
 const visible=el=>el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&el.getClientRects().length>0&&!el.disabled&&!el.readOnly;
 const passwords=[...document.querySelectorAll('input[type=password]')].filter(visible);
 if(passwords.length!==1)return false;
 const field=passwords[0],form=field.form;
 if(!form||field.autocomplete==='new-password'||form.hasAttribute('target')||form.querySelector('[formaction],[formmethod],[formtarget]')||document.querySelector('input[autocomplete=one-time-code],iframe[src*="captcha" i],[data-sitekey]'))return false;
 if(form.getAttribute('method')?.toLowerCase()!=='post'||!form.getAttribute('action'))return false;
 const target=new URL(form.getAttribute('action'),document.baseURI);
 if(target.origin!==location.origin||target.username||target.password||target.search||target.hash)return false;
 const inputs=[...form.querySelectorAll('input')].filter(el=>el.form===form);
 const users=inputs.filter(el=>['text','email'].includes(el.type)&&visible(el));
 if(users.length!==1||!inputs.includes(field)||!users[0].name||!field.name||field.name===users[0].name)return false;
 if(inputs.some(el=>visible(el)&&el.required&&el!==users[0]&&el!==field))return false;
 const hidden=inputs.filter(el=>el.type==='hidden'&&el.name&&!el.disabled);
 if(hidden.some(el=>el.name===users[0].name||el.name===field.name))return false;
 const shape=JSON.stringify([target.href,users[0].name,field.name,hidden.map(el=>el.name)]);
 if(!approved)return shape;
 if(approved!==shape)return false;
 const body=new URLSearchParams();
 for(const el of hidden)body.append(el.name,el.value);
 body.append(users[0].name,user);body.append(field.name,pass);
 const response=await fetch(target.href,{method:'POST',body,credentials:'same-origin',mode:'same-origin',redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(12000)});
 return response.type==='opaqueredirect'||response.ok;
}`;
