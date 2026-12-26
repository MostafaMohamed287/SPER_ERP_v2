const bcrypt = require('bcryptjs');
const pool = require('./src/config/database');
const readline = require('readline');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

rl.question('Enter a NEW Owner password (minimum 10 characters): ', async (password) => {
    try {
        if (password.length < 10) {
            throw new Error('Password must be at least 10 characters.');
        }

        const hash = await bcrypt.hash(password, 10);

        const result = await pool.query(
            `UPDATE public.users
             SET hashed_password = $1,
                 updated_at = NOW()
             WHERE id = $2
             RETURNING username, email, status`,
            [hash, '0768a3be-dc9e-42fc-8327-5051a3a29b47']
        );

        if (!result.rowCount) {
            throw new Error('Owner account not found.');
        }

        const check = await pool.query(
            'SELECT hashed_password FROM public.users WHERE id = $1',
            ['0768a3be-dc9e-42fc-8327-5051a3a29b47']
        );

        const verified = await bcrypt.compare(
            password,
            check.rows[0].hashed_password
        );

        console.log('Account:', result.rows[0].username);
        console.log('Status:', result.rows[0].status);
        console.log('Password verified:', verified);

    } catch (error) {
        console.log('ERROR:', error.message);
    } finally {
        await pool.end();
        rl.close();
    }
});
