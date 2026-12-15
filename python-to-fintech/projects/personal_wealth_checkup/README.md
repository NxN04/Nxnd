# Personal Wealth Checkup

A simple command-line and browser-based calculator for estimating net worth and basic monthly financial indicators.

## Python version

Run with Python 3:

```powershell
py -3 test03.py
```

The script asks for asset, debt, income, expense, and savings amounts. It rejects negative and non-finite values such as `nan` and `inf`.

## Browser version

Run the local web server with Node.js:

```powershell
node server.cjs
```

Then open <http://127.0.0.1:8765/> in a browser. The page calculates results in the browser and does not send entered figures to a server.

Educational estimate only; not financial advice.
