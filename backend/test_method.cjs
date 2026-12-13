const axios = require('axios');

async function test() {
    const token = '9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk';
    const url = `https://api.telegram.org/bot${token}/getMe`;
    
    console.log('1. Testing GET...');
    try {
        const res = await axios.get(url, { timeout: 10000 });
        console.log('GET Success:', res.data.ok);
    } catch (e) {
        console.error('GET Error:', e.message.substring(0, 100));
    }
    
    console.log('2. Testing POST (empty body)...');
    try {
        const res = await axios.post(url, {}, { timeout: 10000 });
        console.log('POST Success:', res.data.ok);
    } catch (e) {
        console.error('POST Error:', e.message.substring(0, 100));
    }
    
    console.log('3. Testing POST with data...');
    try {
        const res = await axios.post(url, { test: 1 }, { timeout: 10000 });
        console.log('POST with data Success:', res.data.ok);
    } catch (e) {
        console.error('POST with data Error:', e.message.substring(0, 100));
    }
}

test();
