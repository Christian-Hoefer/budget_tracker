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

app.get('/', requireAuth, async (req, res) => {
    const userId = res.locals.currentUser.user_id;

    // First day of the current month, e.g. "2026-12-01"
    const now = new Date();
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const monthLabel = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });

    try {
        // This month's budget (budget_month is stored as the 1st of the month)
        const [budgetRows] = await pool.query(
            `SELECT budget_amount, alert_limit
             FROM budgets
             WHERE user_id = ? AND budget_month = ?`,
            [userId, monthStart]
        );

        // Total spent this month + how many expenses
        const [[totals]] = await pool.query(
            `SELECT COALESCE(SUM(amount), 0) AS spent, COUNT(*) AS count
             FROM expenses
             WHERE user_id = ?
               AND expense_date >= ?
               AND expense_date < ? + INTERVAL 1 MONTH`,
            [userId, monthStart, monthStart]
        );

        // Spending per category this month
        const [categoryRows] = await pool.query(
            `SELECT category, SUM(amount) AS total
             FROM expenses
             WHERE user_id = ?
               AND expense_date >= ?
               AND expense_date < ? + INTERVAL 1 MONTH
             GROUP BY category
             ORDER BY total DESC`,
            [userId, monthStart, monthStart]
        );

        // 5 most recent expenses (any month)
        const [recentExpenses] = await pool.query(
            `SELECT amount, category, description, expense_date
             FROM expenses
             WHERE user_id = ?
             ORDER BY expense_date DESC, expense_id DESC
             LIMIT 5`,
            [userId]
        );

        // mysql2 returns DECIMAL/SUM values as strings, so convert to numbers
        const spent = Number(totals.spent);
        const budget = budgetRows[0];
        const budgetAmount = budget ? Number(budget.budget_amount) : 0;
        const alertLimit = budget ? Number(budget.alert_limit) : 0;

        let status = 'ok';
        if (budget && spent > budgetAmount) status = 'over';
        else if (budget && spent >= alertLimit) status = 'alert';

        const summary = {
            hasBudget: Boolean(budget),
            budgetAmount,
            alertLimit,
            spent,
            expenseCount: Number(totals.count),
            remaining: budgetAmount - spent,
            percentUsed: budget ? Math.round((spent / budgetAmount) * 100) : 0,
            alertPercent: budget ? Math.min(Math.round((alertLimit / budgetAmount) * 100), 100) : 0,
            status
        };

        // Each category's share of this month's spending (for the small bars)
        const byCategory = categoryRows.map(row => ({
            category: row.category,
            total: Number(row.total),
            share: spent > 0 ? Math.round((Number(row.total) / spent) * 100) : 0
        }));

        res.render('index', { monthLabel, summary, byCategory, recentExpenses });
    } catch (error) {
        console.error('Dashboard error:', error);
        res.status(500).send('Unable to load dashboard.');
    }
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

// added edit expense loads real expense
app.get('/editExpense', requireAuth, async (req, res) => {
    const userId = res.locals.currentUser.user_id;
    try {
        // all of the user's expenses for the "choose an expense" dropdown
        const [expenses] = await pool.query(
            'SELECT expense_id, amount, category, expense_date, description FROM expenses WHERE user_id = ? ORDER BY expense_date DESC, expense_id DESC',
            [userId]
        );

        // the expense being edited (none until one is picked)
        let expense = null;
        if (req.query.expense_id) {
            const [rows] = await pool.query(
                'SELECT expense_id, amount, category, expense_date, payment_method, description FROM expenses WHERE expense_id = ? AND user_id = ?',
                [req.query.expense_id, userId]
            );
            expense = rows[0] || null;
        }

        res.render('editExpense', { expenses, expense, categories, paymentMethods });
    } catch (error) {
        console.error('Edit expense lookup error:', error);
        res.status(500).send('Unable to load expense.');
    }
});

app.get('/addBudget', requireAuth, (req, res) => {
    res.render('addBudget');
});

// added add expense saves to database
app.post('/addExpense', requireAuth, async (req, res) => {
    const amount = Number(req.body.amount);
    const category = clean(req.body.category);
    const expenseDate = clean(req.body.expense_date);
    const paymentMethod = clean(req.body.payment_method);
    const description = clean(req.body.description);
    if (!amount || amount <= 0 || !categories.includes(category) || !expenseDate || !paymentMethods.includes(paymentMethod) || !description) {
        return res.status(400).send('Please complete every expense field correctly.');
    }
    try {
        await pool.query(
            'INSERT INTO expenses (user_id, amount, category, expense_date, payment_method, description) VALUES (?, ?, ?, ?, ?, ?)',
            [res.locals.currentUser.user_id, amount, category, expenseDate, paymentMethod, description]
        );
        res.redirect('/expenses');
    } catch (error) {
        console.error('Add expense error:', error);
        res.status(500).send('Unable to add expense.');
    }
});

// added edit expense updates database
app.post('/editExpense', requireAuth, async (req, res) => {
    const expenseId = Number(req.body.expense_id);
    const amount = Number(req.body.amount);
    const category = clean(req.body.category);
    const expenseDate = clean(req.body.expense_date);
    const paymentMethod = clean(req.body.payment_method);
    const description = clean(req.body.description);
    if (!expenseId || !amount || amount <= 0 || !categories.includes(category) || !expenseDate || !paymentMethods.includes(paymentMethod) || !description) {
        return res.status(400).send('Please complete every expense field correctly.');
    }
    try {
        await pool.query(
            'UPDATE expenses SET amount = ?, category = ?, expense_date = ?, payment_method = ?, description = ? WHERE expense_id = ? AND user_id = ?',
            [amount, category, expenseDate, paymentMethod, description, expenseId, res.locals.currentUser.user_id]
        );
        res.redirect('/expenses');
    } catch (error) {
        console.error('Edit expense error:', error);
        res.status(500).send('Unable to update expense.');
    }
});

// added add budget saves to database
app.post('/addBudget', requireAuth, async (req, res) => {
    const month = clean(req.body.month);
    const budgetAmount = Number(req.body.budget_amount);
    const alertLimit = Number(req.body.alert_limit) || 0;
    if (!month || !budgetAmount || budgetAmount <= 0) {
        return res.status(400).send('Please complete every budget field correctly.');
    }
    try {
        await pool.query(
            'INSERT INTO budgets (user_id, budget_month, budget_amount, alert_limit) VALUES (?, ?, ?, ?)',
            [res.locals.currentUser.user_id, month + '-01', budgetAmount, alertLimit]
        );
        res.redirect('/budgets');
    } catch (error) {
        console.error('Add budget error:', error);
        res.status(500).send('Unable to add budget.');
    }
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
