/* =========================================================
 * タブ切り替えボタンの動作
 * ========================================================= */

const tab_buttons = document.querySelectorAll('.tab-btn');
const contents = document.querySelectorAll('.content-area');

tab_buttons.forEach(button => {
  button.addEventListener('click', () => {
    // すべてのボタンとコンテンツから active クラスを削除
    tab_buttons.ways = tab_buttons.forEach(btn => btn.classList.remove('active'));
    contents.forEach(content => content.classList.remove('active'));

    // クリックされたボタンに active を追加
    button.classList.add('active');

    // 対応するコンテンツを表示
    const targetId = button.getAttribute('data-target');
    document.getElementById(targetId).classList.add('active');
  });
});


/* =========================================================
 * タブ1・2：課題の登録・確認
 * ========================================================= */
const form = document.getElementById('myForm');
const requiredInputs = document.querySelectorAll('.required-input');
const addBtn = document.getElementById('add-btn');

// 入力状況をチェックする関数
function checkInputs() {
  let allFilled = true;

  // 必須入力欄をループして、空のものがないか確認
  requiredInputs.forEach(input => {
    if (input.value.trim() === '') {
      allFilled = false;
    }
  });

  // すべて入力されていたらボタンを有効化して光らせる
  if (allFilled) {
    addBtn.classList.remove('non-active');
    addBtn.classList.add('is-active');
  } else {
    addBtn.classList.add('non-active');
    addBtn.classList.remove('is-active');
  }
}

// フォーム内で文字が入力されるたびにチェック関数を実行
form.addEventListener('input', checkInputs);

const HOUR_MS = 60 * 60 * 1000;

// 同じポップアップ内で通知が重複することを防ぐ
const alertedTaskIds = new Set();

// 登録ボタンのクリックイベント
addBtn.addEventListener('click', (e) => {
  
  e.preventDefault();

  const name = document.getElementById('task-name').value.trim();
  const deadline = document.getElementById('task-deadline').value;
  const note = document.getElementById('task-note').value.trim();
  const remindInput = document.getElementById('task-remind-time').value;
  const remind = remindInput === '' ? null : Number(remindInput);

  const newTask = {
    name,
    deadline,
    note,
    remind,
    reminded: false,
    id: Date.now()
  };

  const deadlineMs = new Date(deadline).getTime();

  if (addBtn.className == 'add-btn-sample non-active') {
    alert('タスク名・締め切り・通知タイミングを入力してください');
    return;
  }

  if (!Number.isFinite(deadlineMs)) {
    alert('正しい締切を入力してください');
    return;
  }

  chrome.storage.local.get({ tasks: [] }, (result) => {
    const tasks = result.tasks;
    tasks.push(newTask);

    chrome.storage.local.set({ tasks }, () => {
      document.getElementById('task-name').value = '';
      document.getElementById('task-deadline').value = '';
      document.getElementById('task-note').value = '';
      document.getElementById('task-remind-time').value = '';

      checkInputs(); 
      renderTasks();
    });
  });

  alert('タスクを登録しました');
});

// 通知済みフラグをストレージに保存する
function markTaskReminded(taskId) {
  chrome.storage.local.get({ tasks: [] }, (result) => {
    const tasks = result.tasks.map(task =>
      task.id === taskId
        ? { ...task, reminded: true }
        : task
    );

    chrome.storage.local.set({ tasks });
  });
}

// タスク削除
function deleteTask(taskId) {
  chrome.storage.local.get({ tasks: [] }, (result) => {
    const updatedTasks = result.tasks.filter(
      task => task.id !== taskId
    );

    chrome.storage.local.set({ tasks: updatedTasks }, () => {
      alertedTaskIds.delete(taskId);
      renderTasks();
    });
  });
}

// カウントダウンの処理
function renderTasks() {
  chrome.storage.local.get({ tasks: [] }, (result) => {
    const listElement = document.getElementById('task-list');
    listElement.innerHTML = '';

    if (result.tasks.length === 0) {
      listElement.innerText = '登録されたタスクはありません';
      return;
    }

    const sortedTasks = [...result.tasks].sort((a, b) =>
      new Date(a.deadline).getTime() -
      new Date(b.deadline).getTime()
    );

    const now = Date.now();

    sortedTasks.forEach(task => {
      const deadlineMs = new Date(task.deadline).getTime();
      const diff = deadlineMs - now;

      let timeText = '';

      if (diff <= 0) {
        timeText = '締切を過ぎました';
      } else {
        const days = Math.floor(diff / (24 * HOUR_MS));
        const hours = Math.floor(
          (diff % (24 * HOUR_MS)) / HOUR_MS
        );
        const minutes = Math.floor(
          (diff % HOUR_MS) / (60 * 1000)
        );
        const seconds = Math.floor(
          (diff % (60 * 1000)) / 1000
        );

        timeText =
          `${days}日 ${hours}時間 ${minutes}分 ${seconds}秒`;
      }

      // タスク表示
      const item = document.createElement('div');
      item.className = 'task-item';

      const title = document.createElement('strong');
      title.textContent = task.name;
      item.appendChild(title);

      if (task.note) {
        const memo = document.createElement('span');
        memo.className = 'task-memo';
        memo.textContent = `メモ: ${task.note}`;
        item.appendChild(document.createElement('br'));
        item.appendChild(memo);
      }

      const time = document.createElement('span');
      time.className = 'task-time';
      time.textContent = `残り: ${timeText}`;

      item.appendChild(document.createElement('br'));
      item.appendChild(time);

      // 削除ボタン
      const delBtn = document.createElement('button');
      delBtn.className = 'delete-btn';
      delBtn.textContent = '削除';

      delBtn.addEventListener('click', () => {
        deleteTask(task.id);
      });

      item.appendChild(delBtn);
      listElement.appendChild(item);
    });
  });
}

// 初回実行と1秒ごとの定期更新
renderTasks();
setInterval(renderTasks, 1000);


/* =========================================================
 * タブ3：設定
 * ========================================================= */

//ライトモードとダークモードの切り替え
const theme_buttons = document.querySelectorAll('.theme-btn');
const currentTheme = localStorage.getItem('theme');

// 保存されたテーマがあれば適用
if (currentTheme) {
  document.documentElement.setAttribute('data-theme', currentTheme);
  
  // 初期読み込み時に保存されたテーマのボタンをactiveにする
  theme_buttons.forEach(btn => {
    if (btn.getAttribute('data-theme') === currentTheme) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
}

theme_buttons.forEach(button => {
  button.addEventListener('click', () => {
    // すべてのテーマボタンから active クラスを削除
    theme_buttons.forEach(btn => btn.classList.remove('active'));

    // クリックされたボタンに active を追加
    button.classList.add('active');

    // 対応するテーマに変更
    const targetTheme = button.getAttribute('data-theme');
    
    document.documentElement.setAttribute('data-theme', targetTheme);
    localStorage.setItem('theme', targetTheme);
  });
});

//ボタンの色の切り替え
const color_buttons = document.querySelectorAll('.color-btn');
const currentColor = localStorage.getItem('color') || 'magenta';

// 保存されたカラーがあれば適用
if (currentColor) {
  document.documentElement.setAttribute('data-color', currentColor);
  
  // 初期読み込み時に保存されたカラーのボタンをactiveにする
  color_buttons.forEach(btn => {
    if (btn.getAttribute('data-color') === currentColor) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
}

color_buttons.forEach(button => {
  button.addEventListener('click', () => {
    // すべてのテーマボタンから active クラスを削除
    color_buttons.forEach(btn => btn.classList.remove('active'));

    // クリックされたボタンに active を追加
    button.classList.add('active');

    // 対応するカラーに変更
    const targetColor = button.getAttribute('data-color');
    
    document.documentElement.setAttribute('data-color', targetColor);
    localStorage.setItem('color', targetColor);
  });
});