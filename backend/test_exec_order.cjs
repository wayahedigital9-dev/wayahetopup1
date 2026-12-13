// Simulasi urutan eksekusi seperti di dist/index.js
console.log('1. Import dns');
const dns = require('dns');
console.log('   dns.getDefaultResultOrder:', dns.getDefaultResultOrder());

console.log('2. Set dns result order');
dns.setDefaultResultOrder('ipv4first');
console.log('   dns.getDefaultResultOrder:', dns.getDefaultResultOrder());

console.log('3. Import axios');
const axios = require('axios');

console.log('4. Test HTTP request');
axios.get('https://api.telegram.org/bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe', { timeout: 10000 })
    .then(r => console.log('   Success:', r.data.result.first_name))
    .catch(e => console.error('   Error:', e.message.substring(0, 100)));
