// 単一HTMLで 管理する 3作品に、shared/juice.js の 中身を 入れなおす。
// マーカー /* HGJUICE:BEGIN */ 〜 /* HGJUICE:END */ の あいだを 置きかえる。
const fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');
const lib=fs.readFileSync(path.join(root,'shared/juice.js'),'utf8').replace(/\r\n/g,'\n').trimEnd();
for(const id of ['quest','ranger','survivors']){
 const p=path.join(root,'games',id,'index.html');const s=fs.readFileSync(p,'utf8');
 const re=/\/\* HGJUICE:BEGIN \*\/[\s\S]*?\/\* HGJUICE:END \*\//;
 if(!re.test(s))throw Error('Missing HGJUICE markers: '+id);
 fs.writeFileSync(p,s.replace(re,()=>'/* HGJUICE:BEGIN */\n'+lib+'\n/* HGJUICE:END */'));
}
console.log('Updated quest / ranger / survivors juice');
