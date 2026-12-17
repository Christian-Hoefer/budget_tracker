import express from 'express';
import mysql from 'mysql2/promise';

const app = express();
const isProduction = process.env.NODE_ENV === 'production';

app.set('view engine', 'ejs');
app.use(express.static('public'));
app.use(express.urlencoded({ extended: true }));

if (isProduction) app.set('trust proxy', 1);

//setting up database connection pool
const pool = mysql.createPool({
    host: "cwe1u6tjijexv3r6.cbetxkdyhwsb.us-east-1.rds.amazonaws.com",
    user: "oirujbne1wou0wa7",
    password: "t9vmlxuhpoax4uc9",
    database: "py09dh66m4bh1z9g",
    connectionLimit: 10,
    waitForConnections: true
});

const categories = ['Food', 'Rent', 'Essentials', 'Transportation', 'Travel', 'Entertainment', 'Other'];
const paymentMethods = ['Cash', 'Card', 'Other'];

function getCookies(req) {
    return Object.fromEntries(
        (req.headers.cookie || '').split(';').filter(Boolean).map(cookie => {
            const [key, ...value] = cookie.trim().split('=');
            return [key, decodeURIComponent(value.join('='))];
        })
    );
}

async function getCurrentUser(req) {
    const userId = Number(getCookies(req).user_id);
    if (!Number.isInteger(userId) || userId < 1) return null;

    const [rows] = await pool.query(
        'SELECT user_id, name, email FROM users WHERE user_id = ?',
        [userId]
    );
    return rows[0] || null;
}

function setLoginCookie(res, userId) {
    const secure = isProduction ? '; Secure' : '';
    res.setHeader('Set-Cookie', `user_id=${encodeURIComponent(userId)}; Path=/; HttpOnly; SameSite=Lax${secure}`);
}

function clearLoginCookie(res) {
    res.setHeader('Set-Cookie', 'user_id=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

app.use(async (req, res, next) => {
    try {
        res.locals.currentUser = await getCurrentUser(req);
        next();
    } catch (error) {
        console.error('User lookup error:', error);
        res.locals.currentUser = null;
        next();
    }
});

function requireAuth(req, res, next) {
    if (!res.locals.currentUser) return res.redirect('/login');
    next();
}

function clean(value) {
    return String(value || '').trim();
}

app.get('/', (req, res) => {
    if (!res.locals.currentUser) return res.redirect('/login');
    res.render('index');
});

app.get('/login', (req, res) => {
    res.render('login', { error: null, email: '' });
});

app.post('/login', async (req, res) => {
    const email = clean(req.body.email).toLowerCase();
    const password = String(req.body.password || '');

    if (!email || !password) {
        return res.status(400).render('login', {
            error: 'Enter both your email and password.',
            email
        });
    }

    try {
        const [rows] = await pool.query(
            'SELECT user_id, name, email, password FROM users WHERE email = ?',
            [email]
        );
        const user = rows[0];

        if (!user) {
            return res.status(401).render('login', {
                error: 'Invalid email or password.',
                email
            });
        }

        const validPassword = password === user.password;

        if (!validPassword) {
            return res.status(401).render('login', {
                error: 'Invalid email or password.',
                email
            });
        }

        setLoginCookie(res, user.user_id);
        res.redirect('/');
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).render('login', {
            error: 'A database error occurred. Please try again.',
            email
        });
    }
});

app.get('/register', (req, res) => {
    res.render('register', { error: null, form: {} });
});

app.post('/register', async (req, res) => {
    const name = clean(req.body.name);
    const email = clean(req.body.email).toLowerCase();
    const password = String(req.body.password || '');
    const confirmPassword = String(req.body.confirmPassword || '');

    const form = { name, email };

    if (!name || !email || !password || !confirmPassword) {
        return res.status(400).render('register', { error: 'Complete every field.', form });
    }

    if (password.length < 8) {
        return res.status(400).render('register', {
            error: 'Password must be at least 8 characters.',
            form
        });
    }

    if (password !== confirmPassword) {
        return res.status(400).render('register', { error: 'Passwords do not match.', form });
    }

    try {
        const [existing] = await pool.query('SELECT user_id FROM users WHERE email = ?', [email]);
        if (existing.length > 0) {
            return res.status(409).render('register', {
                error: 'An account with that email already exists.',
                form
            });
        }

        const [result] = await pool.query(
            'INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
            [name, email, password]
        );

        setLoginCookie(res, result.insertId);
        res.redirect('/');
    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).render('register', {
            error: 'A database error occurred. Please try again.',
            form
        });
    }
});

app.post('/logout', (req, res) => {
    clearLoginCookie(res);
    res.redirect('/login');
});

app.get('/expenses', requireAuth, async (req, res) => {
    try {
        const [expenses] = await pool.query(
            `SELECT expense_id, amount, category, expense_date,
                    payment_method, description
             FROM expenses
             WHERE user_id = ?
             ORDER BY expense_date DESC, expense_id DESC`,
            [res.locals.currentUser.user_id]
        );
        res.render('expenses', { expenses });
    } catch (error) {
        console.error('Expense lookup error:', error);
        res.status(500).send('Unable to load expenses.');
    }
});

app.get('/budgets', requireAuth, async (req, res) => {
    try {
        const [budgets] = await pool.query(
            `SELECT budget_id, budget_month, budget_amount, alert_limit
             FROM budgets
             WHERE user_id = ?
             ORDER BY budget_month DESC, budget_id DESC`,
            [res.locals.currentUser.user_id]
        );
        res.render('budgets', { budgets });
    } catch (error) {
        console.error('Budget lookup error:', error);
        res.status(500).send('Unable to load budgets.');
    }
});


app.get('/addExpense', requireAuth, (req, res) => {
    res.render('addExpense', { categories, paymentMethods });
});

app.get('/editExpense', requireAuth, (req, res) => {
    const expense = {
        expense_id: req.query.expense_id,
        amount: 42.50,
        category: 'Food',
        expense_date: '2026-12-10',
        payment_method: 'Card',
        description: 'Groceries'
    };
    res.render('editExpense', { expense, categories, paymentMethods });
});

app.get('/addBudget', requireAuth, (req, res) => {
    res.render('addBudget');
});

app.get('/dbTest', requireAuth, async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT CURDATE()');
        res.json(rows);
    } catch (error) {
        console.error('Database error:', error);
        res.status(500).send('Database error');
    }
});

app.use((error, req, res, next) => {
    console.error(error);
    res.status(500).send('Something went wrong.');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Express server running on port ${PORT}`));
