const express = require("express");
const app = express();

app.use(express.json());

app.get("/health", (req, res) => res.send("OK"));
app.get("/profile", (req, res) => res.json({ user: "Narayanan" }));

app.listen(4000, () => console.log("User service running on 4000"));
