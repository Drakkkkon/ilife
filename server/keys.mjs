import {randomBytes} from 'node:crypto';
console.log('ILIFE_OWNER_SECRET='+randomBytes(32).toString('base64url'));
console.log('ILIFE_DEVICE_KEY='+randomBytes(32).toString('base64url'));
console.log('ILIFE_ENCRYPTION_KEY='+randomBytes(32).toString('hex'));
