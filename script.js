"use strict";

/* ========================================
   基本設定
======================================== */

// ブラウザに保存するときに使用するキー
const STORAGE_KEY = "studyQuestData";
const THEME_STORAGE_KEY = "studyQuestTheme";

// 1日に記録できる勉強時間の上限（24時間）
const MAX_STUDY_SECONDS = 24 * 60 * 60;

/* ========================================
   テーマ設定
======================================== */

// 保存されているテーマを読み込む
function getSavedTheme() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === "dark"
      ? "dark"
      : "light";
  } catch (error) {
    console.warn("テーマ設定を読み込めませんでした:", error);
    return "light";
  }
}

// ライトモード・ダークモードを画面に反映する
function applyTheme(theme) {
  const normalizedTheme = theme === "dark" ? "dark" : "light";

  document.documentElement.dataset.theme = normalizedTheme;

  const button = $("themeToggleBtn");

  if (button) {
    const isDark = normalizedTheme === "dark";

    button.textContent = isDark ? "☀️ ライト" : "🌙 ダーク";

    button.setAttribute(
      "aria-label",
      isDark ? "ライトモードに切り替え" : "ダークモードに切り替え"
    );

    button.setAttribute("aria-pressed", String(isDark));
  }
}

// テーマ切り替えボタンが押されたときの処理
function toggleTheme() {
  const nextTheme =
    document.documentElement.dataset.theme === "dark"
      ? "light"
      : "dark";

  applyTheme(nextTheme);

  try {
    localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  } catch (error) {
    console.warn("テーマ設定を保存できませんでした:", error);
  }
}

/* ========================================
   データ管理
======================================== */

// 初回起動時に使用するデータ
const defaultData = {
  totalMinutes: 0,
  totalXP: 0,
  points: 0,
  dailyGoal: 60,

  records: [],

  tasks: [],
  nextTaskId: 1,

  rewards: [],
  nextRewardId: 1,

  claimedBadges: []
};

// 保存済みデータを読み込む
function loadData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (!saved) {
      return structuredClone(defaultData);
    }

    const parsed = JSON.parse(saved);

    return {
      ...structuredClone(defaultData),
      ...parsed,

      records: Array.isArray(parsed.records)
        ? parsed.records
        : [],

      tasks: Array.isArray(parsed.tasks)
        ? parsed.tasks
        : [],

      rewards: Array.isArray(parsed.rewards)
        ? parsed.rewards
        : [],

      claimedBadges: Array.isArray(parsed.claimedBadges)
        ? parsed.claimedBadges
        : []
    };
  } catch (error) {
    console.error("データの読み込みに失敗しました:", error);
    return structuredClone(defaultData);
  }
}

// アプリで使用するデータ
let data = loadData();

// データをブラウザに保存する
function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch (error) {
    console.error("データの保存に失敗しました:", error);

    alert(
      "データを保存できませんでした。\n" +
      "ブラウザの保存容量や設定を確認してください。"
    );

    return false;
  }
}

// HTML要素をIDから取得する
function $(id) {
  return document.getElementById(id);
}

/* ========================================
   日付・時間の共通処理
======================================== */

// 日付を YYYY-MM-DD 形式にする
function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");

  return `${y}-${m}-${d}`;
}

// Todoの期限ステータスを判定する（未完了のみ対象）
// 戻り値: null / { type: "overdue"|"today"|"soon", label: "期限切れ" など }
function getDueStatus(task) {
  if (!task.date || task.completed) {
    return null;
  }

  const todayStr = localDateKey();
  const [ty, tm, td] = todayStr.split("-").map(Number);
  const [dy, dm, dd] = task.date.split("-").map(Number);

  const todayMs = new Date(ty, tm - 1, td).getTime();
  const dueMs = new Date(dy, dm - 1, dd).getTime();

  // 何日差か計算（マイナスなら期限切れ）
  const diffDays = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return { type: "overdue", label: `期限切れ（${Math.abs(diffDays)}日超過）` };
  }

  if (diffDays === 0) {
    return { type: "today", label: "今日が期限" };
  }

  if (diffDays <= 3) {
    return { type: "soon", label: `あと${diffDays}日` };
  }

  return null;
}

// 分数を「○時間○分」の形式に変換する
function formatMinutes(minutes) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;

  if (hours === 0) {
    return `${mins}分`;
  }

  return mins === 0
    ? `${hours}時間`
    : `${hours}時間${mins}分`;
}

// 全勉強記録の合計時間を取得する
function totalStudyMinutes() {
  return data.records.reduce(
    (sum, record) =>
      sum + Math.floor((record.seconds || 0) / 60),
    0
  );
}

// 今日の勉強時間を取得する
function todayStudyMinutes() {
  const today = localDateKey();

  return data.records
    .filter(record => record.date === today)
    .reduce(
      (sum, record) =>
        sum + Math.floor((record.seconds || 0) / 60),
      0
    );
}

// 指定した日付の記録済み秒数を取得する
function getRecordedSeconds(date) {
  return data.records
    .filter(record => record.date === date)
    .reduce(
      (sum, record) => sum + Math.max(0, Number(record.seconds) || 0),
      0
    );
}

// 指定した日付に残っている記録可能時間を取得する
function getRemainingSeconds(date = localDateKey()) {
  return Math.max(
    0,
    MAX_STUDY_SECONDS - getRecordedSeconds(date)
  );
}

// 勉強した日数を取得する
function getStudyDays() {
  return new Set(
    data.records.map(record => record.date)
  ).size;
}

// 連続勉強日数を取得する
function getStreak() {
  const studyDates = new Set(
    data.records.map(record => record.date)
  );

  let streak = 0;
  const date = new Date();

  // 今日まだ勉強していなければ昨日から数える
  if (!studyDates.has(localDateKey(date))) {
    date.setDate(date.getDate() - 1);
  }

  while (studyDates.has(localDateKey(date))) {
    streak++;
    date.setDate(date.getDate() - 1);
  }

  return streak;
}

/* ========================================
   レベル・実績
======================================== */

// 各レベルに必要なXPを計算する
// Lv.1からLv.2は100XP。
// その後はレベルが1上がるごとに50XPずつ増える。
function getXPRequiredForLevel(level) {
  return 100 + (level - 1) * 50;
}

// 実績一覧
const badges = [
  {
    id: "first",
    icon: "🌱",
    name: "はじめの一歩",
    description: "勉強を1回記録する",
    reward: 10,
    condition: () => data.records.length >= 1
  },
  {
    id: "minutes60",
    icon: "⏰",
    name: "1時間達成",
    description: "累計60分勉強する",
    reward: 20,
    condition: () => totalStudyMinutes() >= 60
  },
  {
    id: "minutes300",
    icon: "📚",
    name: "勉強家",
    description: "累計300分勉強する",
    reward: 30,
    condition: () => totalStudyMinutes() >= 300
  },
  {
    id: "minutes600",
    icon: "🎓",
    name: "努力の達人",
    description: "累計600分勉強する",
    reward: 50,
    condition: () => totalStudyMinutes() >= 600
  },
  {
    id: "minutes1000",
    icon: "👑",
    name: "1000分の壁",
    description: "累計1000分勉強する",
    reward: 100,
    condition: () => totalStudyMinutes() >= 1000
  },
  {
    id: "days3",
    icon: "🔥",
    name: "継続の力",
    description: "連続3日勉強する",
    reward: 30,
    condition: () => getStreak() >= 3
  },
  {
    id: "days7",
    icon: "🌟",
    name: "1週間チャレンジ",
    description: "連続7日勉強する",
    reward: 70,
    condition: () => getStreak() >= 7
  },
  {
    id: "records10",
    icon: "📝",
    name: "記録マスター",
    description: "勉強を10回記録する",
    reward: 30,
    condition: () => data.records.length >= 10
  },
  {
    id: "todo5",
    icon: "✅",
    name: "タスククリア",
    description: "Todoを5個完了する",
    reward: 25,
    condition: () =>
      data.tasks.filter(task => task.completed).length >= 5
  },
  {
    id: "todo20",
    icon: "🏅",
    name: "タスクの達人",
    description: "Todoを20個完了する",
    reward: 60,
    condition: () =>
      data.tasks.filter(task => task.completed).length >= 20
  }
];

// 実績の達成状況を確認する
function checkBadges() {
  let changed = false;

  badges.forEach(badge => {
    if (
      badge.condition() &&
      !data.claimedBadges.includes(badge.id)
    ) {
      data.claimedBadges.push(badge.id);
      data.points += badge.reward;
      changed = true;

      alert(
        `🏆 実績解除！\n${badge.name}\nボーナス +${badge.reward} pt`
      );
    }
  });

  if (changed) {
    saveData();
  }
}

// 実績一覧を画面に表示する
function renderBadges() {
  $("badgeList").innerHTML = "";

  badges.forEach(badge => {
    const unlocked = data.claimedBadges.includes(badge.id);
    const card = document.createElement("div");

    card.className =
      `badge-card ${unlocked ? "" : "locked"}`;

    card.innerHTML = `
      <div class="badge-icon">${badge.icon}</div>
      <strong>${badge.name}</strong>
      <p>${badge.description}</p>
      <p>${unlocked ? "解除済み" : `報酬 ${badge.reward} pt`}</p>
    `;

    $("badgeList").appendChild(card);
  });
}

// 累計XPから現在のレベルと進捗を計算する
function renderLevel() {
  let remainingXP = Math.max(
    0,
    Number(data.totalXP) || 0
  );

  let level = 1;
  let requiredXP = getXPRequiredForLevel(level);

  // 現在のXPから、レベルアップに必要なXPを順番に引く
  while (remainingXP >= requiredXP) {
    remainingXP -= requiredXP;
    level++;

    requiredXP = getXPRequiredForLevel(level);
  }

  $("level").textContent =
    `Lv.${level} ${getLevelName(level)}`;

  $("levelText").textContent =
    `${remainingXP} / ${requiredXP} XP`;

  $("levelBar").style.width =
    `${remainingXP / requiredXP * 100}%`;
}

// レベルに応じた称号を返す
function getLevelName(level) {
  if (level >= 20) return "伝説の賢者";
  if (level >= 10) return "マスター";
  if (level >= 5) return "上級者";
  if (level >= 3) return "中級者";

  return "ビギナー";
}

/* ========================================
   勉強記録
======================================== */

// タイマーで計測した時間を勉強記録に追加する
function addStudyRecord(subject, seconds, date = localDateKey()) {
  seconds = Math.floor(Number(seconds));

  if (!Number.isFinite(seconds) || seconds <= 0) {
    alert("勉強時間がありません。");
    return false;
  }

  // 指定日の24時間上限を超えていないか確認する
  const remaining = getRemainingSeconds(date);

  if (seconds > remaining) {
    alert(
      "その日の勉強時間の上限（24時間）に達しています。"
    );
    return false;
  }

  const minutes = Math.floor(seconds / 60);

  if (minutes < 1) {
    alert("1分以上勉強してから記録してください。");
    return false;
  }

  // 1分につき1XP、10分につき1ポイント
  const xp = minutes;
  const earnedPoints = Math.floor(minutes / 10);

  data.records.push({
    id: Date.now() + Math.random(),
    subject: subject.trim() || "勉強",
    seconds,
    date,
    xp,
    points: earnedPoints
  });

  data.totalXP += xp;
  data.points += earnedPoints;

  saveData();
  checkBadges();
  render();

  alert(
    `勉強を記録したよ！\n${formatMinutes(minutes)}\n+${xp} XP / +${earnedPoints} pt`
  );

  return true;
}

// 勉強記録を削除する
function deleteRecord(id) {
  const record = data.records.find(
    item => item.id === id
  );

  if (!record) return;

  const minutes = Math.floor(record.seconds / 60);

  const ok = confirm(
    `この勉強記録を削除しますか？\n\n` +
    `${record.subject}：${formatMinutes(minutes)}\n\n` +
    `削除すると、この記録で獲得したXPとポイントも差し引かれます。`
  );

  if (!ok) return;

  data.records = data.records.filter(
    item => item.id !== id
  );

  data.totalXP = Math.max(
    0,
    data.totalXP - (record.xp || 0)
  );

  data.points = Math.max(
    0,
    data.points - (record.points || 0)
  );

  // 解除済み実績と実績ボーナスは維持する
  saveData();
  render();
}

/* ========================================
   勉強タイマー
======================================== */

// タイマーの状態を管理する変数
let timerInterval = null;
let timerRunning = false;
let timerStartedAt = null;

// 一時停止までに計測した秒数
let elapsedBeforeStart = 0;

// タイマーを開始した日付
let timerDate = null;

// タイマー開始時点で、その日に計測できる最大秒数
let timerMaxSeconds = 0;

// タイマー表示を HH:MM:SS に変換する
function formatClock(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  return [h, m, s]
    .map(value => String(value).padStart(2, "0"))
    .join(":");
}

// タイマーの経過秒数を取得する
function getElapsedSeconds() {
  if (!timerRunning || !timerStartedAt) {
    return elapsedBeforeStart;
  }

  const now = Date.now();

  // 日付が変わった場合は、前日終了時点までで計算する
  let endTime = now;

  if (localDateKey() !== timerDate) {
    const [year, month, day] = timerDate.split("-").map(Number);
    endTime = new Date(year, month - 1, day + 1).getTime();
  }

  const currentElapsed =
    elapsedBeforeStart +
    Math.floor((endTime - timerStartedAt) / 1000);

  // その日の残り時間を超えないようにする
  return Math.min(
    timerMaxSeconds,
    Math.max(0, currentElapsed)
  );
}

// 今日の残り記録時間を画面に表示する
function renderDailyRemaining() {
  let remaining = getRemainingSeconds();

  // タイマー実行中なら、現在の経過時間も差し引く
  if (
    timerRunning &&
    timerDate === localDateKey()
  ) {
    remaining = Math.max(
      0,
      remaining - getElapsedSeconds()
    );
  }

  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);

  if (remaining <= 0) {
    $("dailyRemaining").textContent = "上限に達しました";
  } else {
    $("dailyRemaining").textContent =
      `残り ${hours}時間${minutes}分`;
  }
}

// タイマー表示を更新する
function updateTimerDisplay() {
  // 日付が変わったら、前日分のタイマーを停止する
  if (
    timerRunning &&
    timerDate !== localDateKey()
  ) {
    elapsedBeforeStart = getElapsedSeconds();

    timerRunning = false;
    timerStartedAt = null;

    clearInterval(timerInterval);
    timerInterval = null;

    $("startBtn").disabled = true;
    $("pauseBtn").disabled = true;
    $("finishBtn").disabled = false;

    $("timerStatus").textContent =
      "日付が変わりました。前日の勉強時間を終了して記録してください。";
  }

  const elapsed = getElapsedSeconds();

  $("timerDisplay").textContent =
    formatClock(elapsed);

  renderDailyRemaining();

  // その日の上限まで計測した場合は自動停止する
  if (
    elapsed >= timerMaxSeconds &&
    timerRunning
  ) {
    elapsedBeforeStart = timerMaxSeconds;

    timerRunning = false;
    timerStartedAt = null;

    clearInterval(timerInterval);
    timerInterval = null;

    $("startBtn").disabled = true;
    $("pauseBtn").disabled = true;
    $("finishBtn").disabled = false;

    $("timerStatus").textContent =
      "今日の24時間上限に達しました。終了して記録してください。";
  }

  // タイマーが停止している場合もボタン状態を更新する
  if (!timerRunning) {
    renderDailyRemaining();
  }
}

// タイマーを開始する
function startTimer() {
  if (timerRunning) return;

  const today = localDateKey();

  // 前日から続いている一時停止タイマーは新しい日に引き継がない
  if (timerDate && timerDate !== today) {
    timerDate = null;
    elapsedBeforeStart = 0;
    timerMaxSeconds = 0;

    $("timerDisplay").textContent = "00:00:00";
  }

  // 新しいタイマーセッションの場合
  if (!timerDate) {
    timerDate = today;
    elapsedBeforeStart = 0;

    // 今日すでに記録した時間を差し引く
    timerMaxSeconds = getRemainingSeconds(today);
  }

  if (timerMaxSeconds <= 0) {
    alert(
      "今日の勉強時間は24時間の上限に達しています。"
    );

    $("startBtn").disabled = true;
    renderDailyRemaining();
    return;
  }

  if (elapsedBeforeStart >= timerMaxSeconds) {
    alert("今日の記録可能時間を使い切っています。");
    return;
  }

  timerRunning = true;
  timerStartedAt = Date.now();

  timerInterval = setInterval(
    updateTimerDisplay,
    250
  );

  $("startBtn").disabled = true;
  $("pauseBtn").disabled = false;
  $("finishBtn").disabled = false;

  $("timerStatus").textContent = "集中タイム中！";

  updateTimerDisplay();
}

// タイマーを一時停止する
function pauseTimer() {
  if (!timerRunning) return;

  elapsedBeforeStart = getElapsedSeconds();

  timerRunning = false;
  timerStartedAt = null;

  clearInterval(timerInterval);
  timerInterval = null;

  updateTimerDisplay();

  $("startBtn").disabled =
    elapsedBeforeStart >= timerMaxSeconds;

  $("pauseBtn").disabled = true;

  $("timerStatus").textContent =
    elapsedBeforeStart >= timerMaxSeconds
      ? "今日の24時間上限に達しました。終了して記録してください。"
      : "一時停止中";
}

// タイマーを終了して記録する
function finishTimer() {
  // 実行中なら終了時点の時間を確定する
  if (timerRunning) {
    elapsedBeforeStart = getElapsedSeconds();
  }

  const seconds = Math.min(
    elapsedBeforeStart,
    timerMaxSeconds
  );

  // 記録対象の日付を保持する
  const recordDate = timerDate || localDateKey();

  clearInterval(timerInterval);
  timerInterval = null;

  timerRunning = false;
  timerStartedAt = null;

  // タイマー状態を初期化する
  elapsedBeforeStart = 0;
  timerDate = null;
  timerMaxSeconds = 0;

  $("startBtn").disabled = false;
  $("pauseBtn").disabled = true;
  $("finishBtn").disabled = true;

  $("timerDisplay").textContent = "00:00:00";
  $("timerStatus").textContent = "勉強お疲れさま！";

  if (seconds >= 60) {
    // タイマーを開始した日付で記録する
    addStudyRecord(
      $("timerSubject").value,
      seconds,
      recordDate
    );
  } else {
    alert("1分未満のため、記録されませんでした。");
  }

  // 今日の残り時間を再表示する
  renderDailyRemaining();
}

/* ========================================
   今日の目標
======================================== */

// 目標時間を保存する
function saveGoal() {
  const goal = Number($("dailyGoal").value);

  if (
    !Number.isInteger(goal) ||
    goal < 1 ||
    goal > 1440
  ) {
    alert("目標時間は1〜1440分で入力してください。");
    return;
  }

  data.dailyGoal = goal;

  saveData();
  render();
}

/* ========================================
   Todoリスト
======================================== */

// 新しいTodoを追加する
function addTodo() {
  const title = $("todoInput").value.trim();
  const date = $("todoDate").value;
  const priority = $("todoPriority").value;

  if (!title) {
    alert("Todoを入力してください。");
    return;
  }

  data.tasks.push({
    id: data.nextTaskId++,
    title,
    date,
    priority,
    completed: false,
    earnedPoints: 0
  });

  $("todoInput").value = "";
  $("todoDate").value = "";

  saveData();
  render();
}

// Todoの達成・未達成を切り替える
function toggleTodo(id) {
  const task = data.tasks.find(
    item => item.id === id
  );

  if (!task) return;

  task.completed = !task.completed;

  if (task.completed) {
    // 優先度によって獲得ポイントを変える
    const reward = {
      low: 3,
      normal: 5,
      high: 10
    }[task.priority] || 5;

    data.points += reward;
    task.earnedPoints = reward;

    alert(`Todo達成！ +${reward} pt`);
  } else {
    // 未達成に戻した場合は獲得ポイントを取り消す
    data.points = Math.max(
      0,
      data.points - (task.earnedPoints || 0)
    );

    task.earnedPoints = 0;
  }

  saveData();
  checkBadges();
  render();
}

// Todoを削除する
function deleteTodo(id) {
  const task = data.tasks.find(
    item => item.id === id
  );

  if (!task) return;

  // 達成済みの場合は獲得ポイントを取り消す
  const refund = task.completed
    ? (Number(task.earnedPoints) || 0)
    : 0;

  const message = refund > 0
    ? `このTodoを削除しますか？\n\n「${task.title}」\n\n獲得済みの ${refund} pt は取り消されます。`
    : `このTodoを削除しますか？\n\n「${task.title}」`;

  const ok = confirm(message);

  if (!ok) return;

  if (refund > 0) {
    data.points = Math.max(
      0,
      data.points - refund
    );
  }

  data.tasks = data.tasks.filter(
    item => item.id !== id
  );

  // 解除済み実績と実績ボーナスは維持する
  saveData();
  render();
}

// Todo一覧を画面に表示する
function renderTodos() {
  const list = $("todoList");
  list.innerHTML = "";

  const completed = data.tasks.filter(
    task => task.completed
  ).length;

  const total = data.tasks.length;
  const remaining = total - completed;

  const rate = total === 0
    ? 0
    : Math.round(completed / total * 100);

  $("todoCount").textContent =
    `残り ${remaining} 件（全部で ${total} 件）`;

  $("todoProgressBar").style.width =
    `${rate}%`;

  $("todoProgressText").textContent =
    `${completed} / ${total} 完了`;

  if (total === 0) {
    list.innerHTML =
      `<li class="empty-state">まだやることがありません。</li>`;
    return;
  }

  const priorityNames = {
    high: "高",
    normal: "普通",
    low: "低"
  };

  // 未完了のTodoを先に表示し、期限順に並べる
  [...data.tasks]
    .sort((a, b) => {
      if (a.completed !== b.completed) {
        return Number(a.completed) - Number(b.completed);
      }

      return (a.date || "9999-99-99").localeCompare(
        b.date || "9999-99-99"
      );
    })
    .forEach(task => {
      const li = document.createElement("li");

      li.className =
        `todo-item ${task.completed ? "completed" : ""}`;

      // 完了チェックボックス
      const checkbox = document.createElement("input");

      checkbox.type = "checkbox";
      checkbox.className = "todo-checkbox";
      checkbox.checked = task.completed;

      checkbox.addEventListener(
        "change",
        () => toggleTodo(task.id)
      );

      // Todoの内容
      const main = document.createElement("div");
      main.className = "todo-main";

      const title = document.createElement("div");
      title.className = "todo-title";
      title.textContent = task.title;

      const meta = document.createElement("div");
      meta.className = "todo-meta";

      // 優先度表示
      const priority = document.createElement("span");

      priority.className =
        `priority ${task.priority}`;

      priority.textContent =
        `優先度：${priorityNames[task.priority] || "普通"}`;

      meta.appendChild(priority);

      // 期限が設定されている場合は表示する
      if (task.date) {
        const dateText = document.createElement("span");
        dateText.textContent = `期限：${task.date}`;
        meta.appendChild(dateText);

        const status = getDueStatus(task);
        if (status) {
          const badge = document.createElement("span");
          badge.className = `due-badge ${status.type}`;
          badge.textContent = status.label;
          meta.appendChild(badge);
        }
      }

      main.append(title, meta);

      // 削除ボタン
      const actions = document.createElement("div");
      actions.className = "todo-actions";

      const deleteBtn = document.createElement("button");

      deleteBtn.className = "small-btn delete-btn";
      deleteBtn.textContent = "削除";

      deleteBtn.addEventListener(
        "click",
        () => deleteTodo(task.id)
      );

      actions.appendChild(deleteBtn);

      li.append(checkbox, main, actions);
      list.appendChild(li);
    });
}

/* ========================================
   週間勉強グラフ
======================================== */

// 過去7日間の勉強時間をグラフにする
function renderWeeklyChart() {
  const chart = $("weeklyChart");
  chart.innerHTML = "";

  const days = [];
  const today = new Date();

  for (let i = 6; i >= 0; i--) {
    const date = new Date(today);

    date.setDate(today.getDate() - i);

    const key = localDateKey(date);

    const minutes = data.records
      .filter(record => record.date === key)
      .reduce(
        (sum, record) =>
          sum + Math.floor(record.seconds / 60),
        0
      );

    days.push({
      label: ["日", "月", "火", "水", "木", "金", "土"][date.getDay()],
      minutes
    });
  }

  const max = Math.max(
    60,
    ...days.map(day => day.minutes)
  );

  const total = days.reduce(
    (sum, day) => sum + day.minutes,
    0
  );

  $("weeklyTotal").textContent =
    `合計 ${formatMinutes(total)}`;

  days.forEach(day => {
    const column = document.createElement("div");
    column.className = "chart-column";

    const value = document.createElement("span");
    value.className = "chart-value";
    value.textContent = day.minutes;

    const wrap = document.createElement("div");
    wrap.className = "chart-bar-wrap";

    const bar = document.createElement("div");
    bar.className = "chart-bar";

    bar.style.height =
      `${Math.max(3, day.minutes / max * 100)}%`;

    bar.title = `${day.minutes}分`;

    const label = document.createElement("span");
    label.className = "chart-day";
    label.textContent = day.label;

    wrap.appendChild(bar);
    column.append(value, wrap, label);

    chart.appendChild(column);
  });
}

/* ========================================
   勉強カレンダー
======================================== */

// カレンダーで表示している月と選択中の日付
let calendarDate = new Date();
let selectedDate = localDateKey();

// カレンダー本体を描画する
function renderCalendar() {
  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();

  $("calendarTitle").textContent =
    `${year}年 ${month + 1}月`;

  const grid = $("calendarGrid");
  grid.innerHTML = "";

  const firstDay =
    new Date(year, month, 1).getDay();

  const lastDate =
    new Date(year, month + 1, 0).getDate();

  const today = localDateKey();

  // 月初めまでの空白マス
  for (let i = 0; i < firstDay; i++) {
    const blank = document.createElement("button");

    blank.className = "calendar-day";
    blank.disabled = true;

    blank.setAttribute("aria-hidden", "true");

    grid.appendChild(blank);
  }

  // 1日から月末までの日付を表示
  for (let day = 1; day <= lastDate; day++) {
    const date = new Date(year, month, day);
    const key = localDateKey(date);

    // 勉強記録があるか
    const hasStudy = data.records.some(
      record => record.date === key
    );

    // 期限がこの日のTodo一覧を取得
    const dayTasks = data.tasks.filter(
      task => task.date === key
    );
    const hasTodo = dayTasks.length > 0;

    const button = document.createElement("button");

    button.className = "calendar-day";
    button.textContent = day;

    if (key === today) {
      button.classList.add("today");
    }

    if (key === selectedDate) {
      button.classList.add("selected");
    }

    if (hasStudy) {
      button.classList.add("has-study");
    }

    // 期限がこの日のTodoの数だけ印を表示する
    if (hasTodo) {
      button.classList.add("has-todo");

      const dotsWrap = document.createElement("div");
      dotsWrap.className = "calendar-todo-dots";

      // 重要な順（期限切れ → 今日・間近 → 通常）に並べ替え
      const statusOrder = task => {
        const s = getDueStatus(task);
        if (!s) return 2;
        if (s.type === "overdue") return 0;
        return 1;
      };

      const sortedTasks = [...dayTasks].sort(
        (a, b) => statusOrder(a) - statusOrder(b)
      );

      // 最大3個まで丸を表示する
      const maxDots = 3;
      sortedTasks.slice(0, maxDots).forEach(task => {
        const dot = document.createElement("span");
        dot.className = "calendar-todo-dot";

        const status = getDueStatus(task);
        if (status) {
          dot.classList.add(
            status.type === "overdue" ? "overdue" : "soon"
          );
        }

        dotsWrap.appendChild(dot);
      });

      // 4件以上ある場合は「+1」のように残り件数を表示
      if (sortedTasks.length > maxDots) {
        const more = document.createElement("span");
        more.className = "calendar-todo-more";
        more.textContent = `+${sortedTasks.length - maxDots}`;
        dotsWrap.appendChild(more);
      }

      button.appendChild(dotsWrap);
    }

    // 日付を選択したら詳細を更新する
    button.addEventListener("click", () => {
      selectedDate = key;

      renderCalendar();
      renderCalendarDetail();
    });

    grid.appendChild(button);
  }

  renderCalendarDetail();
}

// 選択した日付の勉強記録とTodoを表示する
function renderCalendarDetail() {
  const records = data.records.filter(
    record => record.date === selectedDate
  );

  const tasks = data.tasks.filter(
    task => task.date === selectedDate
  );

  const total = records.reduce(
    (sum, record) =>
      sum + Math.floor(record.seconds / 60),
    0
  );

  const detail = $("calendarDetail");
  detail.innerHTML = "";

  // 日付の見出し
  const dateHeading = document.createElement("strong");
  dateHeading.textContent = `${selectedDate}`;
  detail.appendChild(dateHeading);

  // 勉強記録セクション
  const studySection = document.createElement("div");
  studySection.className = "calendar-detail-section";

  const studyTitle = document.createElement("strong");
  studyTitle.textContent = records.length > 0
    ? `📖 勉強記録（合計 ${formatMinutes(total)}）`
    : "📖 勉強記録";

  studySection.appendChild(studyTitle);

  if (records.length === 0) {
    const emptyStudy = document.createElement("p");
    emptyStudy.className = "muted";
    emptyStudy.style.margin = "4px 0 0";
    emptyStudy.textContent = "まだ勉強記録はありません。";
    studySection.appendChild(emptyStudy);
  } else {
    const studyList = document.createElement("ul");
    studyList.className = "calendar-detail-list";

    records.forEach(record => {
      const item = document.createElement("li");
      item.textContent =
        `${record.subject}：${formatMinutes(Math.floor(record.seconds / 60))}`;
      studyList.appendChild(item);
    });

    studySection.appendChild(studyList);
  }

  detail.appendChild(studySection);

  // Todoセクション
  const todoSection = document.createElement("div");
  todoSection.className = "calendar-detail-section";

  const todoTitle = document.createElement("strong");
  todoTitle.textContent = `📋 この日が期限のTodo（${tasks.length}件）`;
  todoSection.appendChild(todoTitle);

  if (tasks.length === 0) {
    const emptyTodo = document.createElement("p");
    emptyTodo.className = "muted";
    emptyTodo.style.margin = "4px 0 0";
    emptyTodo.textContent = "この日が期限のTodoはありません。";
    todoSection.appendChild(emptyTodo);
  } else {
    const priorityNames = {
      high: "高",
      normal: "普通",
      low: "低"
    };

    const todoList = document.createElement("ul");
    todoList.className = "calendar-detail-list";

    tasks.forEach(task => {
      const item = document.createElement("li");
      item.className = `calendar-todo-item ${task.completed ? "completed" : ""}`;

      // 既存のTodoと同じ toggleTodo() を呼ぶチェックボックス
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "todo-checkbox";
      checkbox.checked = task.completed;

      checkbox.addEventListener("change", () => {
        toggleTodo(task.id);
      });

      const label = document.createElement("span");
      label.textContent =
        `${task.title}（優先度：${priorityNames[task.priority] || "普通"}）`;

      item.append(checkbox, label);

      // 期限切れ・今日・間近のバッジを追加
      const status = getDueStatus(task);
      if (status) {
        const badge = document.createElement("span");
        badge.className = `due-badge ${status.type}`;
        badge.textContent = status.label;
        item.appendChild(badge);
      }

      todoList.appendChild(item);
    });

    todoSection.appendChild(todoList);
  }

  detail.appendChild(todoSection);

  // 凡例（丸の色が何を意味するかの案内）
  const legend = document.createElement("div");
  legend.className = "calendar-legend";
  legend.innerHTML = `
    <span><span class="legend-dot todo"></span>Todo期限</span>
    <span><span class="legend-dot soon"></span>今日・間近（3日以内）</span>
    <span><span class="legend-dot overdue"></span>期限切れ</span>
    <span><span class="legend-dot study"></span>勉強記録</span>
  `;
  detail.appendChild(legend);
}

// カレンダーの月を変更する
function changeCalendarMonth(amount) {
  calendarDate = new Date(
    calendarDate.getFullYear(),
    calendarDate.getMonth() + amount,
    1
  );

  renderCalendar();
}

/* ========================================
   報酬ショップ
======================================== */

// 報酬を追加する
function addReward() {
  const name = $("rewardName").value.trim();
  const cost = Number($("rewardCost").value);

  if (!name) {
    alert("報酬名を入力してください。");
    return;
  }

  if (!Number.isInteger(cost) || cost <= 0) {
    alert("必要コインは1以上の整数にしてください。");
    return;
  }

  data.rewards.push({
    id: data.nextRewardId++,
    name,
    cost
  });

  $("rewardName").value = "";
  $("rewardCost").value = "";

  saveData();
  render();
}

// 報酬とポイントを交換する
function exchangeReward(id) {
  const reward = data.rewards.find(
    item => item.id === id
  );

  if (!reward) return;

  if (data.points < reward.cost) {
    alert("ポイントが足りません！");
    return;
  }

  const ok = confirm(
    `「${reward.name}」と交換しますか？\n${reward.cost} ptを使います。`
  );

  if (!ok) return;

  data.points -= reward.cost;

  saveData();
  render();

  alert(`「${reward.name}」と交換しました！`);
}

// 報酬を削除する
function deleteReward(id) {
  const reward = data.rewards.find(
    item => item.id === id
  );

  if (!reward) return;

  const ok = confirm(
    `この報酬をショップから削除しますか？\n\n「${reward.name}」`
  );

  if (!ok) return;

  data.rewards = data.rewards.filter(
    item => item.id !== id
  );

  saveData();
  render();
}

// 報酬ショップを画面に表示する
function renderRewards() {
  const list = $("rewardList");
  list.innerHTML = "";

  if (data.rewards.length === 0) {
    list.innerHTML =
      `<div class="empty-state">報酬はまだありません。自分へのごほうびを登録しよう！</div>`;

    return;
  }

  data.rewards.forEach(reward => {
    const item = document.createElement("div");
    item.className = "reward-item";

    const main = document.createElement("div");
    main.className = "reward-main";

    const name = document.createElement("strong");
    name.textContent = reward.name;

    const cost = document.createElement("div");
    cost.className = "reward-cost";
    cost.textContent = `${reward.cost} pt`;

    main.append(name, cost);

    const actions = document.createElement("div");
    actions.className = "reward-actions";

    const exchangeBtn = document.createElement("button");

    exchangeBtn.className = "small-btn";
    exchangeBtn.textContent = "交換";

    exchangeBtn.addEventListener(
      "click",
      () => exchangeReward(reward.id)
    );

    const deleteBtn = document.createElement("button");

    deleteBtn.className = "small-btn delete-btn";
    deleteBtn.textContent = "削除";

    deleteBtn.addEventListener(
      "click",
      () => deleteReward(reward.id)
    );

    actions.append(exchangeBtn, deleteBtn);

    item.append(main, actions);

    list.appendChild(item);
  });
}

/* ========================================
   勉強履歴
======================================== */

// 勉強履歴を画面に表示する
function renderHistory() {
  const list = $("historyList");
  list.innerHTML = "";

  if (data.records.length === 0) {
    list.innerHTML =
      `<div class="empty-state">勉強履歴はまだありません。</div>`;

    return;
  }

  // 新しい記録を上に表示する
  [...data.records]
    .sort((a, b) => {
      if (a.date !== b.date) {
        return b.date.localeCompare(a.date);
      }

      return b.id - a.id;
    })
    .forEach(record => {
      const item = document.createElement("div");
      item.className = "history-item";

      const main = document.createElement("div");
      main.className = "history-main";

      const title = document.createElement("strong");
      title.textContent = record.subject;

      const meta = document.createElement("div");
      meta.className = "history-meta";

      meta.textContent =
        `${record.date} · ${formatMinutes(Math.floor(record.seconds / 60))} · +${record.xp || 0} XP · +${record.points || 0} pt`;

      main.append(title, meta);

      const actions = document.createElement("div");
      actions.className = "history-actions";

      const deleteBtn = document.createElement("button");

      deleteBtn.className = "small-btn delete-btn";
      deleteBtn.textContent = "削除";

      deleteBtn.addEventListener(
        "click",
        () => deleteRecord(record.id)
      );

      actions.appendChild(deleteBtn);

      item.append(main, actions);

      list.appendChild(item);
    });
}

/* ========================================
   アプリ全体の表示更新
======================================== */

// すべての画面情報を最新データに更新する
function render() {
  const totalMinutes = totalStudyMinutes();
  const todayMinutes = todayStudyMinutes();

  const goal = Math.max(
    1,
    Number(data.dailyGoal) || 60
  );

  const rate = Math.min(
    100,
    Math.round(todayMinutes / goal * 100)
  );

  // 今日の日付
  $("todayDate").textContent =
    new Date().toLocaleDateString("ja-JP", {
      year: "numeric",
      month: "long",
      day: "numeric",
      weekday: "short"
    });

  // 基本ステータス
  $("totalTime").textContent =
    formatMinutes(totalMinutes);

  $("points").textContent =
    `${data.points} pt`;

  $("studyDays").textContent =
    `${getStreak()}日`;

  $("recordCount").textContent =
    `${data.records.length}件`;

  // 今日の目標
  $("dailyGoal").value = goal;

  $("todayRate").textContent =
    `${rate}%`;

  $("todayProgress").textContent =
    `${formatMinutes(todayMinutes)} / ${formatMinutes(goal)}`;

  $("todayBar").style.width =
    `${rate}%`;

  // ショップの所持ポイント
  $("shopPoints").textContent =
    `${data.points} pt`;

  // 各機能の表示を更新
  renderLevel();
  renderDailyRemaining();
  renderTodos();
  renderWeeklyChart();
  renderCalendar();
  renderBadges();
  renderRewards();
  renderHistory();
}

/* ========================================
   全データ削除
======================================== */

// 保存されているデータをすべて初期化する
function resetAllData() {
  const ok = confirm(
    "本当にすべてのデータを削除しますか？\n\n" +
    "勉強記録・ポイント・実績・Todo・報酬がすべて消えます。\n" +
    "この操作は取り消せません。"
  );

  if (!ok) return;

  const secondOk = confirm(
    "最終確認です。\nStudyQuestの保存データをすべて削除しますか？"
  );

  if (!secondOk) return;

  // タイマーを停止する
  clearInterval(timerInterval);

  timerInterval = null;
  timerRunning = false;
  timerStartedAt = null;

  elapsedBeforeStart = 0;
  timerDate = null;
  timerMaxSeconds = 0;

  // データを初期状態に戻す
  data = structuredClone(defaultData);

  const saved = saveData();

  // タイマー画面も初期化する
  $("timerDisplay").textContent = "00:00:00";
  $("timerStatus").textContent = "勉強を始めよう！";
  $("timerSubject").value = "";

  $("startBtn").disabled = false;
  $("pauseBtn").disabled = true;
  $("finishBtn").disabled = true;

  // カレンダーを今月に戻す
  calendarDate = new Date();
  selectedDate = localDateKey();

  render();

  if (saved) {
    alert("すべてのデータを削除しました。");
  } else {
    alert("画面上ではリセットしましたが、保存に失敗しました。");
  }
}

/* ========================================
   イベント登録
======================================== */

// ボタンと入力欄にイベントを設定する
function initializeApp() {
  // テーマ切り替え
  applyTheme(getSavedTheme());

  $("themeToggleBtn").addEventListener(
    "click",
    toggleTheme
  );

  // タイマー操作
  $("startBtn").addEventListener(
    "click",
    startTimer
  );

  $("pauseBtn").addEventListener(
    "click",
    pauseTimer
  );

  $("finishBtn").addEventListener(
    "click",
    finishTimer
  );

  // 目標時間
  $("saveGoalBtn").addEventListener(
    "click",
    saveGoal
  );

  // Todo追加
  $("addTodoBtn").addEventListener(
    "click",
    addTodo
  );

  $("todoInput").addEventListener("keydown", event => {
    if (event.key === "Enter") {
      addTodo();
    }
  });

  // カレンダーの月移動
  $("calendarPrev").addEventListener(
    "click",
    () => changeCalendarMonth(-1)
  );

  $("calendarNext").addEventListener(
    "click",
    () => changeCalendarMonth(1)
  );

  // 報酬ショップ
  $("addRewardBtn").addEventListener(
    "click",
    addReward
  );

  // データ全消去
  $("resetDataBtn").addEventListener(
    "click",
    resetAllData
  );

  // 保存されている目標時間を入力欄に反映する
  $("dailyGoal").value = data.dailyGoal;

  // 実績確認と初回表示
  checkBadges();
  render();
  updateTimerDisplay();
}

/* ========================================
   タブ切り替え
======================================== */

// タブの切り替えとキーボード操作を設定する
function initializeTabs() {
  const tabButtons = Array.from(
    document.querySelectorAll("[data-tab-target]")
  );

  const tabPanels = Array.from(
    document.querySelectorAll("[data-tab-panel]")
  );

  // 指定されたタブを表示する
  function activateTab(tabName, moveFocus = false) {
    tabButtons.forEach(button => {
      const selected =
        button.dataset.tabTarget === tabName;

      button.classList.toggle("active", selected);

      button.setAttribute(
        "aria-selected",
        String(selected)
      );

      button.tabIndex = selected ? 0 : -1;

      if (selected && moveFocus) {
        button.focus();
      }
    });

    tabPanels.forEach(panel => {
      const selected =
        panel.dataset.tabPanel === tabName;

      panel.classList.toggle("active", selected);
      panel.hidden = !selected;
    });
  }

  // タブボタンのクリック・キーボード操作
  tabButtons.forEach((button, index) => {
    button.addEventListener("click", () => {
      activateTab(button.dataset.tabTarget);
    });

    button.addEventListener("keydown", event => {
      let nextIndex = index;

      if (event.key === "ArrowRight") {
        nextIndex = (index + 1) % tabButtons.length;
      } else if (event.key === "ArrowLeft") {
        nextIndex =
          (index - 1 + tabButtons.length) % tabButtons.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = tabButtons.length - 1;
      } else {
        return;
      }

      event.preventDefault();

      activateTab(
        tabButtons[nextIndex].dataset.tabTarget,
        true
      );
    });
  });

  // 最初に選択されているタブを表示する
  const initial =
    tabButtons.find(button =>
      button.classList.contains("active")
    ) || tabButtons[0];

  if (initial) {
    activateTab(initial.dataset.tabTarget);
  }
}

/* ========================================
   アプリ起動
======================================== */

// アプリの初期化を実行する
initializeApp();
initializeTabs();