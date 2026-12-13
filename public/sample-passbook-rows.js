// Rows of the fictional sample passbook photos (public/sample-passbook-*.png), as the on-machine reader reads them.
// Used where the server has no document reader (Vercel), so the officer console sample button still works.
export const SAMPLE_PASSBOOK_ROWS = Object.freeze({
 "ramesh": [
  {
   "date": "2026-11-12",
   "description": "NEFT-SAL-ACME TEXTILES NOV",
   "credit": 18200,
   "debit": null
  },
  {
   "date": "2026-11-15",
   "description": "UPI/GROCERY",
   "credit": null,
   "debit": 720
  },
  {
   "date": "2026-11-22",
   "description": "UPI/ELECTRICITY",
   "credit": null,
   "debit": 1080
  },
  {
   "date": "2026-11-28",
   "description": "ATM WDL",
   "credit": null,
   "debit": 2000
  },
  {
   "date": "2026-12-04",
   "description": "UPI/RECHARGE",
   "credit": null,
   "debit": 299
  },
  {
   "date": "2026-12-11",
   "description": "NEFT CR EPFO PF SETTL",
   "credit": 48500,
   "debit": null
  },
  {
   "date": "2026-12-11",
   "description": "UPI/MEDICAL",
   "credit": null,
   "debit": 350
  }
 ],
 "lakshmi": [
  {
   "date": "2026-11-10",
   "description": "NEFT-SAL-DEMO CARE HOSPITAL",
   "credit": 24600,
   "debit": null
  },
  {
   "date": "2026-11-14",
   "description": "UPI/GROCERY",
   "credit": null,
   "debit": 860
  },
  {
   "date": "2026-11-20",
   "description": "UPI/SCHOOL FEE",
   "credit": null,
   "debit": 2500
  },
  {
   "date": "2026-11-26",
   "description": "UPI/ELECTRICITY",
   "credit": null,
   "debit": 940
  },
  {
   "date": "2026-12-01",
   "description": "ATM WDL",
   "credit": null,
   "debit": 3000
  },
  {
   "date": "2026-12-06",
   "description": "UPI/MEDICAL",
   "credit": null,
   "debit": 480
  },
  {
   "date": "2026-12-10",
   "description": "NEFT-SAL-DEMO CARE HOSPITAL",
   "credit": 24600,
   "debit": null
  }
 ],
 "suresh": [
  {
   "date": "2026-11-05",
   "description": "NEFT-SAL-SHIELD FACILITY OCT",
   "credit": 16400,
   "debit": null
  },
  {
   "date": "2026-11-09",
   "description": "UPI/GROCERY",
   "credit": null,
   "debit": 640
  },
  {
   "date": "2026-11-14",
   "description": "ATM WDL",
   "credit": null,
   "debit": 3000
  },
  {
   "date": "2026-11-18",
   "description": "UPI/RENT",
   "credit": null,
   "debit": 5500
  },
  {
   "date": "2026-11-24",
   "description": "NEFT CR EPFO PF SETTL",
   "credit": 67500,
   "debit": null
  },
  {
   "date": "2026-11-27",
   "description": "UPI/MEDICAL",
   "credit": null,
   "debit": 420
  },
  {
   "date": "2026-12-05",
   "description": "NEFT-SAL-SHIELD FACILITY NOV",
   "credit": 16400,
   "debit": null
  }
 ],
 "savitri": [
  {
   "date": "2026-11-03",
   "description": "PENSION CR EPS WIDOW",
   "credit": 3150,
   "debit": null
  },
  {
   "date": "2026-11-08",
   "description": "UPI/GROCERY",
   "credit": null,
   "debit": 880
  },
  {
   "date": "2026-11-16",
   "description": "ATM WDL",
   "credit": null,
   "debit": 2000
  },
  {
   "date": "2026-11-22",
   "description": "UPI/ELECTRICITY",
   "credit": null,
   "debit": 610
  },
  {
   "date": "2026-11-30",
   "description": "ATM WDL",
   "credit": null,
   "debit": 1500
  },
  {
   "date": "2026-12-03",
   "description": "PENSION CR EPS WIDOW",
   "credit": 3150,
   "debit": null
  },
  {
   "date": "2026-12-09",
   "description": "UPI/RECHARGE",
   "credit": null,
   "debit": 199
  }
 ],
 "venkat": [
  {
   "date": "2026-11-07",
   "description": "NEFT-QUICKDROP PAYOUT",
   "credit": 9800,
   "debit": null
  },
  {
   "date": "2026-11-12",
   "description": "UPI/FUEL",
   "credit": null,
   "debit": 1200
  },
  {
   "date": "2026-11-19",
   "description": "UPI/MOBILE EMI",
   "credit": null,
   "debit": 1450
  },
  {
   "date": "2026-11-26",
   "description": "NEFT CR EPFO PF SETTL",
   "credit": 41800,
   "debit": null
  },
  {
   "date": "2026-11-28",
   "description": "ATM WDL",
   "credit": null,
   "debit": 2500
  },
  {
   "date": "2026-12-02",
   "description": "UPI/GROCERY",
   "credit": null,
   "debit": 760
  },
  {
   "date": "2026-12-07",
   "description": "NEFT-QUICKDROP PAYOUT",
   "credit": 10150,
   "debit": null
  }
 ]
});

// Guided demo, scenario A: Savitri's passbook page after the authority re-made the payment (fictional; not a rendered image).
export const REPAID_PASSBOOK_ROWS = Object.freeze({
  savitri: Object.freeze([...SAMPLE_PASSBOOK_ROWS.savitri, Object.freeze({ date: '2026-12-12', description: 'NEFT EPFO DEATH CLAIM SETTL DEMO-PF-04', credit: 132400, debit: null })]),
});
