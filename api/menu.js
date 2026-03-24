const API_URL =
  "https://student.bennetterp.camu.in/api/mess-management/get-student-menu-list";
const UPSTASH_REDIS_REST_URL = process.env.UPSTASH_REDIS_REST_URL;
const UPSTASH_REDIS_REST_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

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
    const cacheKey = cacheKeyForDay(day);

    if (UPSTASH_REDIS_REST_URL && UPSTASH_REDIS_REST_TOKEN) {
      const cached = await redisGet(cacheKey);
      if (cached) {
        res.status(200).json(JSON.parse(cached));
        return;
      }
    }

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

    if (UPSTASH_REDIS_REST_URL && UPSTASH_REDIS_REST_TOKEN) {
      // Only cache when we have a successful, non-empty meal list
      if (response.ok && Array.isArray(meals) && meals.length > 0) {
        const ttlSeconds = secondsUntilNext0005IST();
        await redisSetEx(cacheKey, ttlSeconds, JSON.stringify(result));
      }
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

function cacheKeyForDay(day) {
  const dateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return `menu:${dateStr}:${day}`;
}

function secondsUntilNext0005IST() {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(now).map((p) => [p.type, p.value])
  );

  const year = Number(parts.year);
  const month = Number(parts.month) - 1;
  const day = Number(parts.day);
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  const second = Number(parts.second);

  const currentIST = new Date(Date.UTC(year, month, day, hour, minute, second));
  // 00:05 IST cutoff (midnight + 5 minutes)
  const cutoffIST = new Date(Date.UTC(year, month, day, 0, 5, 0));

  let target = cutoffIST;
  if (currentIST >= cutoffIST) {
    target = new Date(Date.UTC(year, month, day + 1, 0, 5, 0));
  }

  const diffMs = target.getTime() - currentIST.getTime();
  return Math.max(60, Math.ceil(diffMs / 1000));
}

async function redisGet(key) {
  const url = `${UPSTASH_REDIS_REST_URL}/get/${encodeURIComponent(key)}`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${UPSTASH_REDIS_REST_TOKEN}` },
  });
  const data = await resp.json();
  return data?.result ?? null;
}

async function redisSetEx(key, ttlSeconds, value) {
  const url = `${UPSTASH_REDIS_REST_URL}/set/${encodeURIComponent(
    key
  )}/${encodeURIComponent(value)}?EX=${ttlSeconds}`;
  await fetch(url, {
    headers: { Authorization: `Bearer ${UPSTASH_REDIS_REST_TOKEN}` },
  });
}
