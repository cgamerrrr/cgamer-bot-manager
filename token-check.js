'use strict';
async function validateTwitchToken(axios,token,login){
 if(!/^oauth:[a-z0-9]+$/i.test(token||''))return {ok:false,invalid:true,message:'Токен отсутствует или имеет неверный формат.'};
 try{
  const {data}=await axios.get('https://id.twitch.tv/oauth2/validate',{headers:{Authorization:'OAuth '+token.slice(6)},timeout:10000,maxRedirects:0});
  if(!data?.login||data.login.toLowerCase()!==login.toLowerCase())return {ok:false,invalid:true,message:'Токен принадлежит другому аккаунту.'};
  if(!['chat:read','chat:edit'].every(s=>data.scopes?.includes(s)))return {ok:false,invalid:true,message:'У токена нет разрешений chat:read и chat:edit.'};
  if(data.expires_in===0)return {ok:false,invalid:true,message:'Срок токена истёк.'};
  return {ok:true,message:'Токен действителен.',expiresIn:Math.max(0,Number(data.expires_in)||0)};
 }catch(e){return Number(e.response?.status)===401?{ok:false,invalid:true,message:'Токен отозван или истёк.'}:{ok:false,invalid:false,message:'Не удалось проверить токен: сеть или сервис Twitch недоступны.'};}
}
module.exports={validateTwitchToken};
