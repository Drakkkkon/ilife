'use strict';
// Права доступа к базе. Эмулятор Firebase на 127.0.0.1:9000, только вымышленные пользователи.
const fs = require('fs'), path = require('path'), add = JSON.parse(fs.readFileSync(path.join(__dirname, '../../firebase/ilife3.rules.json'), 'utf8'));
const own = 'auth != null && auth.uid === $uid', b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = uid => b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ sub: uid, user_id: uid, uid, iat: 1, exp: 4e9, aud: 'x', iss: 'https://securetoken.google.com/x' }) + '.';
const variants = {
    'правило на $uid': { users: { $uid: { '.read': own, '.write': own } } },
    'по приложениям + ilife3.rules.json': { users: { $uid: { apps: { ilife: { '.read': own, '.write': own }, polka: { '.read': own, '.write': own }, ...add } } } }
};
let bad = 0, n = 0; const say = (ok, t) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'СБОЙ ') + t); };
(async () => {
    let i = 0; for (const [name, rules] of Object.entries(variants)) {
        const ns = 'rules' + Date.now().toString(36) + i++, u = (p, who) => 'http://127.0.0.1:9000/' + p + '.json?ns=' + ns + (who ? '&auth=' + token(who) : '');
        const put = async (p, who, v) => (await fetch(u(p, who), { method: v === null ? 'DELETE' : 'PUT', body: v === null ? undefined : JSON.stringify(v) })).status, get = async (p, who) => (await fetch(u(p, who))).status;
        const r = await fetch('http://127.0.0.1:9000/.settings/rules.json?ns=' + ns, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ rules }) }); say(r.status === 200, name + ': правила приняты базой ' + (r.status === 200 ? '' : await r.text()));
        const s = at => ({ json: '{}', updatedAt: at, v: 1 }), G = 'users/anna/apps/ilife3';
        say(await put(G, 'anna', s(10)) === 200 && await get(G, 'anna') === 200, name + ': владелец пишет и читает защищённую копию');
        say(await put('users/anna/apps/ilife', 'anna', s(10)) === 200, name + ': прежнее место работает');
        say(await get(G, 'boris') === 401 && await put(G, 'boris', s(99)) === 401, name + ': другой пользователь не читает и не пишет');
        say(await get('users/anna/apps/ilife', 'boris') === 401 && await put('users/anna/apps/ilife', 'boris', s(99)) === 401, name + ': прежнее место для другого пользователя закрыто');
        say(await get(G) === 401 && await put(G, '', s(99)) === 401, name + ': гость без входа не читает и не пишет');
        for (const p of ['', 'users', 'users/anna']) say(await get(p, 'boris') === 401, name + ': чужой список «/' + p + '» закрыт');
        if (i === 2) {
            say(await put(G, 'anna', s(5)) !== 200, name + ': более старая копия не заменяет новую'); say(await put(G, 'anna', s(11)) === 200, name + ': более новая принимается');
            say(await put(G, 'anna', null) !== 200, name + ': копию нельзя стереть'); say(await put(G, 'anna', { updatedAt: 50, v: 1 }) !== 200, name + ': снимок без записей не принимается');
            say(await put('users/anna/apps/polka', 'anna', { any: 1 }) === 200, name + ': соседнее приложение не затронуто');
        }
    }
    console.log('Итого: ' + (n - bad) + ' из ' + n); process.exit(bad ? 1 : 0);
})();
