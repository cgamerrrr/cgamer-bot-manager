'use strict';
async function validateTwitchToken(axios,token,login,requiredScopes=['chat:read','chat:edit']){
 const value=String(token||'').trim();
 if(!value)return {ok:false,invalid:true,code:'missing',message:'OAuth-токен не добавлен. Вставь Access Token с префиксом oauth:.'};
 if(!/^oauth:[a-z0-9]+$/i.test(value))return {ok:false,invalid:true,code:'format',message:'Неверный формат. Требуется oauth: и сам Access Token без пробелов, Bearer и кавычек.'};
 try{
  const {data}=await axios.get('https://id.twitch.tv/oauth2/validate',{headers:{Authorization:'OAuth '+value.slice(6)},timeout:10000,maxRedirects:0});
  if(!data?.login)return {ok:false,invalid:true,code:'identity',message:'Twitch не вернул имя владельца токена. Получи новый пользовательский Access Token.'};
  if(login&&data.login.toLowerCase()!==String(login).trim().replace(/^@/,'').toLowerCase())return {ok:false,invalid:true,code:'wrong-account',login:data.login,message:`Токен принадлежит аккаунту ${data.login}, а в настройках указан ${login}. Укажи правильный логин бота или получи токен для нужного аккаунта.`};
  const scopes=Array.isArray(data.scopes)?data.scopes:[];
  const required=Array.isArray(requiredScopes)?requiredScopes:[];
  const missing=required.filter(s=>!scopes.includes(s));
  if(missing.length)return {ok:false,invalid:true,code:'scopes',message:`Не хватает разрешений: ${missing.join(', ')}. Повтори авторизацию и выдай оба разрешения.`};
  const expires=Number(data.expires_in);
  if(Number.isFinite(expires)&&expires<=0)return {ok:false,invalid:true,code:'expired',message:'Twitch подтвердил, что срок Access Token истёк. Получи новый токен; добавление oauth: срок не продлевает.'};
  return {ok:true,code:'valid',login:data.login,userId:String(data.user_id||''),scopes, message:'Токен действителен, аккаунт и разрешения совпадают.',expiresIn:Number.isFinite(expires)?expires:null};
 }catch(e){
  const status=Number(e.response?.status);
  if(status===401)return {ok:false,invalid:true,code:'revoked-or-expired',message:'Twitch вернул HTTP 401: токен истёк, отозван или скопирован не полностью. Получи новый Access Token.'};
  if(status===403)return {ok:false,invalid:true,code:'forbidden',message:'Twitch отказал в проверке (HTTP 403). Проверь авторизацию приложения и полученный токен.'};
  return {ok:false,invalid:false,code:'network',message:`Не удалось связаться с Twitch (${status||'сетевая ошибка'}). Проверь интернет, VPN/прокси и повтори проверку.`};
 }
}
module.exports={validateTwitchToken};
