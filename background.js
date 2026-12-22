
const ALARM_PREFIX = 'task-reminder-';

// 通知処理中のタスクIDを記録して重複処理を防ぐ
const processingTasks = new Set();

// アラーム同期処理の重複を防ぐ
let syncPromise = Promise.resolve();

/* =========================================================
 * 初期化・イベント登録
 * ========================================================= */

// 拡張機能のインストール・更新時
chrome.runtime.onInstalled.addListener(() => {
  queueSync(false);
});

// Chrome起動時
chrome.runtime.onStartup.addListener(() => {
  queueSync(true);
});

// タスクの追加・削除・変更を検知
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.tasks) {
    queueSync(false);
  }
});

// アラーム実行時
chrome.alarms.onAlarm.addListener((alarm) => {
  if (!alarm.name.startsWith(ALARM_PREFIX)) return;

  const taskId = alarm.name.slice(ALARM_PREFIX.length);
  notifyTask(taskId);
});

// Service Worker起動時にもアラームを同期
queueSync(false);


/* =========================================================
 * リマインド時刻の計算
 * ========================================================= */

function getRemindAt(task) {
  if (
    task.remind === null ||
    task.remind === undefined ||
    task.remind === '' ||
    !Number.isFinite(Number(task.remind)) ||
    Number(task.remind) < 0
  ) {
    return null;
  }

  const deadline = new Date(task.deadline).getTime();

  if (!Number.isFinite(deadline)) return null;

  return deadline - Number(task.remind) * 60 * 60 * 1000;
}


/* =========================================================
 * アラーム同期
 * ========================================================= */

// 同期処理を順番に実行する
function queueSync(isChromeStartup) {
  syncPromise = syncPromise
    .then(() => syncAlarms(isChromeStartup))
    .catch(error => {
      console.error('アラーム同期エラー:', error);
    });

  return syncPromise;
}


// 保存済みタスクとアラームを同期する
async function syncAlarms(isChromeStartup) {
  const { tasks = [] } =
    await chrome.storage.local.get({ tasks: [] });

  const alarms = await chrome.alarms.getAll();

  const alarmMap = new Map(
    alarms.map(alarm => [alarm.name, alarm])
  );

  const validAlarmNames = new Set();

  const now = Date.now();

  for (const task of tasks) {
    const taskId = String(task.id);
    const alarmName = ALARM_PREFIX + taskId;

    const remindAt = getRemindAt(task);

    // リマインド未設定・不正なタスク
    if (remindAt === null) {
      await chrome.alarms.clear(alarmName);
      continue;
    }

    // 通知済みのタスクにはアラームを設定しない
    if (task.reminded) {
      await chrome.alarms.clear(alarmName);

      // Chrome起動時は既存仕様どおり再通知する
      if (isChromeStartup && remindAt <= now) {
        await notifyTask(taskId, true);
      }

      continue;
    }

    // リマインド時刻を過ぎている場合は即時通知
    if (remindAt <= now) {
      await chrome.alarms.clear(alarmName);
      await notifyTask(taskId);
      continue;
    }

    validAlarmNames.add(alarmName);

    const existingAlarm = alarmMap.get(alarmName);

    // 既存アラームの時刻が変更されていれば再設定
    if (
      !existingAlarm ||
      Math.abs(existingAlarm.scheduledTime - remindAt) > 1000
    ) {
      await chrome.alarms.create(alarmName, {
        when: remindAt
      });
    }
  }

  // 削除済みタスクなどの不要なアラームを削除
  for (const alarm of alarms) {
    if (
      alarm.name.startsWith(ALARM_PREFIX) &&
      !validAlarmNames.has(alarm.name)
    ) {
      // 現在有効なタスクのアラームは残す
      const taskId = alarm.name.slice(ALARM_PREFIX.length);

      const taskExists = tasks.some(
        task => String(task.id) === taskId
      );

      if (!taskExists) {
        await chrome.alarms.clear(alarm.name);
      }
    }
  }
}


/* =========================================================
 * 通知処理
 * ========================================================= */

async function notifyTask(taskId, force = false) {
  // 同じタスクの通知処理が進行中なら終了
  if (processingTasks.has(taskId)) return;

  processingTasks.add(taskId);

  try {
    const { tasks = [] } =
      await chrome.storage.local.get({ tasks: [] });

    const task = tasks.find(
      item => String(item.id) === taskId
    );

    if (!task) return;

    const remindAt = getRemindAt(task);

    if (remindAt === null || remindAt > Date.now()) {
      return;
    }

    // 通知済みなら通常は再通知しない
    if (task.reminded && !force) return;

    const deadline = new Date(task.deadline).getTime();
    const remaining = deadline - Date.now();

    let message;

    if (remaining <= 0) {
      message =
        '締切を過ぎています。タスクの対応状況を確認してください。';
    } else {
      const totalMinutes = Math.floor(
        remaining / (60 * 1000)
      );

      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;

      message =
        `締切まで残り ${hours}時間 ${minutes}分 です。`;
    }

    // Windowsに通知を送信
    await chrome.notifications.create(
      `task-${task.id}`,
      {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon128.png'),
        title: `タスクのリマインド：${task.name}`,
        message,
        priority: 2
      }
    );

    // 通知済みフラグを保存
    const updatedTasks = tasks.map(item =>
      String(item.id) === taskId
        ? { ...item, reminded: true }
        : item
    );

    await chrome.storage.local.set({
      tasks: updatedTasks
    });

    console.log('リマインド通知:', task.name);

  } catch (error) {
    console.error(
      `通知に失敗しました (${taskId}):`,
      error
    );

  } finally {
    processingTasks.delete(taskId);
  }
}
