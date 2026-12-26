const bcrypt = require('bcryptjs');
const pool = require('./src/config/database');
const readline = require('readline');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

rl.question('Enter Owner password: ', async (password) => {
    try {
        const result = await pool.query(
            'SELECT username, email, status, hashed_password FROM public.users WHERE username = $1',
            ['mostafa.owner']
        );

        const user = result.rows[0];

        console.log('User found:', !!user);

        if (user) {
            console.log('Username:', user.username);
            console.log('Status:', user.status);
            console.log('Hash exists:', !!user.hashed_password);
            console.log('Hash length:', user.hashed_password?.length);
            console.log(
                'Password match:',
                await bcrypt.compare(password, user.hashed_password)
            );
        }
    } catch (error) {
        console.log('ERROR:', error.message);
    } finally {
        await pool.end();
        rl.close();
    }
});
