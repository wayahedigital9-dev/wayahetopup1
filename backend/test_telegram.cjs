const axios = require('axios');

async function test() {
    try {
        const token = '9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk';
        const url = `https://api.telegram.org/bot${token}/getMe`;
        console.log('Testing Telegram API from Node.js...');
        const startTime = Date.now();
        const res = await axios.get(url, { timeout: 15000 });
        console.log('Success! Time:', (Date.now() - startTime) + 'ms');
        console.log('Bot:', res.data.result.first_name);
    } catch (e) {
        console.error('Error:', e.message);
        if (e.response) {
            console.error('Status:', e.response.status);
        }
    }
}

test();
