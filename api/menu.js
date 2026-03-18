const API_URL =
  "https://student.bennetterp.camu.in/api/mess-management/get-student-menu-list";

module.exports = async function handler(req, res) {
  try {
    if (req.method !== "GET" && req.method !== "POST") {
      res.status(405).json({ error: "Method not allowed" });
      return;
    }

    const inId = process.env.IN_ID;
    const stuId = process.env.STU_ID;
    const cookie = process.env.CAMU_COOKIE; // full cookie string

    if (!inId || !stuId || !cookie) {
      res.status(500).json({
        error: "Missing env vars. Required: IN_ID, STU_ID, CAMU_COOKIE",
      });
      return;
    }

    const day = normalizeDay(req.query?.day || req.body?.day || currentDayIST());

    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/plain, */*",
        AppVersion: "v2",
        ClientTzOfst: "330",
        Origin: "https://student.bennetterp.camu.in",
        Referer: "https://student.bennetterp.camu.in/v2/cafeteria",
        "User-Agent": "Mozilla/5.0",
        Cookie: cookie,
      },
      body: JSON.stringify({
        InId: inId,
        day,
        stuId,
      }),
    });

    const json = await response.json();
    const meals = json?.output?.data?.oMealList || [];

    const result = {
      breakfast: "",
      lunch: "",
      snacks: "",
      dinner: "",
      day,
    };

    for (const meal of meals) {
      const name = String(meal?.msCde || "").toLowerCase();
      if (name.includes("breakfast")) result.breakfast = clean(meal.msNme);
      else if (name.includes("lunch")) result.lunch = clean(meal.msNme);
      else if (name.includes("snack")) result.snacks = clean(meal.msNme);
      else if (name.includes("dinner")) result.dinner = clean(meal.msNme);
    }

    res.status(200).json(result);
  } catch (err) {
    res.status(500).json({ error: err.message || "Unknown error" });
  }
};

function clean(text) {
  return String(text || "")
    .split("\n")
    .map((line) => line.split("-")[0].trim())
    .filter(Boolean)
    .join(", ");
}

function normalizeDay(value) {
  const v = String(value || "").trim();
  if (!v) return currentDayIST();
  const map = {
    MON: "MON",
    TUE: "TUE",
    TUES: "TUE",
    TUESDAY: "TUE",
    WED: "WED",
    WEDNESDAY: "WED",
    THU: "THU",
    THUR: "THU",
    THURS: "THU",
    THURSDAY: "THU",
    FRI: "FRI",
    FRIDAY: "FRI",
    SAT: "SAT",
    SATURDAY: "SAT",
    SUN: "SUN",
    SUNDAY: "SUN",
  };
  const key = v.toUpperCase();
  return map[key] || key.slice(0, 3);
}

function currentDayIST() {
  const short = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
  return short.toUpperCase();
}
