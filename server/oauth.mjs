import {random,digest,same} from './store.mjs';
import {InvalidGrantError,InvalidClientError,InvalidTokenError,InvalidRequestError} from '@modelcontextprotocol/sdk/server/auth/errors.js';
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function oauthProvider(store,config) {
 const resource=new URL('/mcp',config.url), now=()=>Math.floor(Date.now()/1000);
 const allowed=uri=>config.redirects.includes(String(uri));
 const tokenPair=(s,clientId,scopes)=>{const access=random(), refresh=random(); s.tokens[digest(access)]={clientId,scopes,expiresAt:now()+3600}; s.refresh[digest(refresh)]={clientId,scopes,expiresAt:now()+30*86400}; return {access_token:access,token_type:'Bearer',expires_in:3600,refresh_token:refresh,scope:scopes.join(' ')};};
 const clean=s=>{for(const k of ['pending','codes','tokens','refresh'])for(const [id,v] of Object.entries(s[k])) if(v.expiresAt<=now())delete s[k][id];};
 const checkResource=r=>{if(r && String(r)!==String(resource))throw new InvalidRequestError('Invalid resource');};
 const provider={
  clientsStore:{getClient:async id=>store.state.clients[id],registerClient:async client=>{
   if(!client.redirect_uris?.length || client.redirect_uris.some(r=>!allowed(r)) || !['none','client_secret_post','client_secret_basic'].includes(client.token_endpoint_auth_method))throw new InvalidClientError('Only explicitly allowed redirect URIs and supported authentication methods');
   return store.update(s=>{if(Object.keys(s.clients).length>=100)throw new InvalidClientError('Too many clients');const c={...client,client_id:random()};s.clients[c.client_id]=c;return c;});
  }},
  async authorize(client,p,res){checkResource(p.resource);if(!allowed(p.redirectUri))throw new InvalidRequestError('Invalid redirect URI');const scopes=p.scopes?.length?p.scopes:['ilife'];if(scopes.some(v=>v!=='ilife'))throw new InvalidRequestError('Invalid scope');const request=random();store.update(s=>{clean(s);s.pending[digest(request)]={clientId:client.client_id,scopes,redirectUri:p.redirectUri,state:p.state,challenge:p.codeChallenge,expiresAt:now()+300};});
   res.set('Cache-Control','no-store').set('Content-Security-Policy',"default-src 'none'; form-action 'self'; frame-ancestors 'none'; style-src 'unsafe-inline'").type('html').send(`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Подключение iLife</title><style>body{font:18px system-ui;max-width:34rem;margin:3rem auto;padding:1rem}input,button{font:inherit;padding:12px;width:100%;box-sizing:border-box;margin:8px 0}</style><h1>Подключение iLife</h1><p>Клиент ${h(client.client_name||'ChatGPT')} запрашивает доступ к выбранным в iLife разделам. Введите отдельный код владельца сервера. Пароль Firebase здесь не нужен.</p><form method="post" action="/consent"><input type="hidden" name="request" value="${h(request)}"><label>Код владельца<input name="secret" type="password" required autocomplete="current-password"></label><button>Разрешить подключение</button></form></html>`);
  },
  consent(req,res){const r=store.state.pending[digest(req.body?.request)];if(!r||r.expiresAt<=now()||!same(req.body?.secret,config.owner))return res.status(403).send('Неверный код или истекший запрос');const code=random();store.update(s=>{delete s.pending[digest(req.body.request)]; s.codes[digest(code)]={...r,expiresAt:now()+120};});const u=new URL(r.redirectUri);u.searchParams.set('code',code);if(r.state!==undefined)u.searchParams.set('state',r.state);res.set('Cache-Control','no-store').redirect(303,u.toString());},
  async challengeForAuthorizationCode(client,code){const c=store.state.codes[digest(code)];if(!c||c.clientId!==client.client_id||c.expiresAt<=now())throw new InvalidGrantError('Invalid code');return c.challenge;},
  async exchangeAuthorizationCode(client,code,verifier,redirectUri,r){checkResource(r);return store.update(s=>{const c=s.codes[digest(code)];if(!c||c.clientId!==client.client_id||c.expiresAt<=now()||c.redirectUri!==redirectUri)throw new InvalidGrantError('Invalid code');delete s.codes[digest(code)];return tokenPair(s,c.clientId,c.scopes);});},
  async exchangeRefreshToken(client,token,scopes,r){checkResource(r);return store.update(s=>{const f=s.refresh[digest(token)];if(!f||f.clientId!==client.client_id||f.expiresAt<=now()||scopes?.some(v=>!f.scopes.includes(v)))throw new InvalidGrantError('Invalid refresh token'); delete s.refresh[digest(token)];return tokenPair(s,f.clientId,scopes||f.scopes);});},
  async verifyAccessToken(token){const t=store.state.tokens[digest(token)];if(!t||t.expiresAt<=now())throw new InvalidTokenError('Invalid access token');return {...t,token,resource};},
  async revokeToken(client,r){store.update(s=>{for(const key of ['tokens','refresh']) {const id=digest(r.token);if(s[key][id]?.clientId===client.client_id)delete s[key][id];}});}
 };return provider;
}
