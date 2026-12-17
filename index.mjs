import express from 'express';
import mysql from 'mysql2/promise';

const app = express();

app.set('view engine', 'ejs');
app.use(express.static('public'));

//for Express to get values using POST method
app.use(express.urlencoded({extended:true}));

//setting up database connection pool
const pool = mysql.createPool({
    host: "cwe1u6tjijexv3r6.cbetxkdyhwsb.us-east-1.rds.amazonaws.com",
    user: "oirujbne1wou0wa7",
    password: "t9vmlxuhpoax4uc9",
    database: "py09dh66m4bh1z9g",
    connectionLimit: 10,
    waitForConnections: true
});

//dropdown and radio button options for the expense forms
const categories = ['Food', 'Rent', 'Essentials', 'Transportation', 'Travel', 'Entertainment', 'Other'];
const paymentMethods = ['Cash', 'Card', 'Other'];

//routes
app.get('/', (req, res) => {
    res.render("index");
});

app.get('/addExpense', (req, res) => {
    res.render("addExpense", { categories, paymentMethods });
});

app.get('/editExpense', (req, res) => {
    //sample expense to preview the pre-filled form
    let expense = {
        expense_id: req.query.expense_id,
        amount: 42.50,
        category: "Food",
        expense_date: "2026-12-10",
        payment_method: "Card",
        description: "Groceries"
    };
    res.render("editExpense", { expense, categories, paymentMethods });
});

app.get('/addBudget', (req, res) => {
    res.render("addBudget");
});


//dbTest
app.get("/dbTest", async(req, res) => {
   try {
        const [rows] = await pool.query("SELECT CURDATE()");
        res.send(rows);
    } catch (err) {
        console.error("Database error:", err);
        res.status(500).send("Database error");
    }
});



const PORT = process.env.PORT || 3000;
app.listen(PORT, ()=>{
    console.log("Express server running")
})
