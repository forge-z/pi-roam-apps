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
