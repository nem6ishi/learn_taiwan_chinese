// 注音ナビ 共通音声再生コアエンジン (Mac Chrome ＆ GitHub Pages 完全耐性・女性ボイス優先版)
(function(window) {
  let currentAudio = null;
  let activeElement = null;
  let sequenceTimer = null;

  // Mac Chrome 用 WebSpeechAPI Voiceの事前プレロード
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.getVoices();
      if (speechSynthesis.onvoiceschanged !== undefined) {
        speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
      }
    } catch (e) {}
  }

  function clearActiveAudio() {
    if (sequenceTimer) {
      clearTimeout(sequenceTimer);
      sequenceTimer = null;
    }

    if (activeElement) {
      activeElement.classList.remove('is-playing');
      activeElement = null;
    }

    document.querySelectorAll('.is-playing').forEach(el => el.classList.remove('is-playing'));

    if (currentAudio) {
      try {
        currentAudio.onended = null;
        currentAudio.onerror = null;
        currentAudio.pause();
        currentAudio.src = '';
      } catch (e) {}
      currentAudio = null;
    }

    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
    }
  }

  // 中国語文を抽出するヘルパー（日本語訳や記号、接頭辞をカット）
  function extractChineseSentence(text) {
    if (!text) return '';
    let cleaned = text.split(/[\(（]/)[0];
    cleaned = cleaned.replace(/^[💬\s]*例文[:：]?\s*/, '');
    return cleaned.trim();
  }

  // 台湾女性ボイス（Google 國語（臺灣） / Meijia）取得
  function getTaiwanVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;
    const zhVoices = voices.filter(v => (v.lang || '').toLowerCase().startsWith('zh'));
    
    // 1. Google 公式の最高品質台湾ボイス「Google 國語（臺灣）」を最優先マッチ
    let targetVoice = zhVoices.find(v => (v.name || '').includes('Google 國語') || (v.name || '').includes('Google 國語（臺灣）'));

    // 2. なければ Meijia / Shelley 等の台湾女性ボイス
    if (!targetVoice) {
      const priorityVoiceNames = ['meijia', 'shelley', 'sandy', 'flo', 'ting-ting'];
      targetVoice = zhVoices.find(v => {
        const nameLower = (v.name || '').toLowerCase();
        return priorityVoiceNames.some(p => nameLower.includes(p));
      });
    }

    // 3. なければ zh-TW ボイス
    if (!targetVoice) {
      targetVoice = zhVoices.find(v => {
        const langLower = (v.lang || '').toLowerCase();
        return langLower.includes('tw') || langLower.includes('zh-tw');
      });
    }

    return targetVoice || zhVoices[0] || null;
  }

  function playZhuyinSound(text, triggerEl = null) {
    if (!text) return;

    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.resume();
      } catch (e) {}
    }

    clearActiveAudio();

    if (triggerEl) {
      activeElement = triggerEl;
      activeElement.classList.add('is-playing');
    }

    const speechMap = window.ZHUYIN_SPEECH_MAP || {};
    let speechText = speechMap[text] || text;

    // TTS音声補正: 「滷」は各種音声エンジンで不自然な途切れや誤読が起きやすいため、自然に発音される「魯」に補正
    if (typeof speechText === 'string' && speechText.includes('滷')) {
      speechText = speechText.replace(/滷/g, '魯');
    }

    playWebSpeechFemale(text, speechText);
  }

  function playWebSpeechFemale(originalText, speechText) {
    if (!('speechSynthesis' in window)) {
      playFallbackBeep();
      clearActiveAudio();
      return;
    }

    try {
      window.speechSynthesis.resume();
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(speechText || originalText);
      utterance.lang = 'zh-TW';
      utterance.rate = 0.85;
      utterance.pitch = 1.05;

      const voice = getTaiwanVoice();
      if (voice) utterance.voice = voice;

      utterance.onend = () => clearActiveAudio();
      utterance.onerror = (err) => {
        console.warn(`[Audio Engine] Speech error for "${originalText}":`, err);
        playFallbackBeep();
        clearActiveAudio();
      };

      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.error('[Audio Engine] Web Speech API error:', e);
      playFallbackBeep();
      clearActiveAudio();
    }
  }

  function playFallbackBeep() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.2);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } catch (e) {}
  }

  window.playZhuyinSound = playZhuyinSound;

  // 全ページ共通: .play-word-sound ＆ .play-symbol-sound ＆ .play-example-sound 自動クリック検出
  if (typeof document !== 'undefined') {
    document.addEventListener('click', function(e) {
      // 1. 例文発音ボタン (.play-example-sound)
      const exampleTarget = e.target.closest('.play-example-sound');
      if (exampleTarget && !e.target.closest('.bookmark-btn')) {
        const sentence = exampleTarget.getAttribute('data-sentence') || exampleTarget.innerText;
        const cleanSentence = extractChineseSentence(sentence);
        if (cleanSentence) {
          playZhuyinSound(cleanSentence, exampleTarget);
        }
        return;
      }

      // 2. 単語発音ボタン / 要素 (.play-word-sound)
      const wordTarget = e.target.closest('.play-word-sound');
      if (wordTarget && !e.target.closest('.bookmark-btn')) {
        const word = wordTarget.getAttribute('data-word');
        if (word) {
          playZhuyinSound(word, wordTarget);
        }
        return;
      }

      // 3. 注音符号クリック (.play-symbol-sound)
      const symbolTarget = e.target.closest('.play-symbol-sound');
      if (symbolTarget && !e.target.closest('.bookmark-btn')) {
        const symbol = symbolTarget.getAttribute('data-symbol');
        if (symbol) {
          playZhuyinSound(symbol, symbolTarget);
        }
        return;
      }
    });
  }

  window.APP_VERSION = 'v1.2.0';

  // ==================== 復習単語帳 管理モジュール ====================
  const DEFAULT_REVIEW_WORDS = [
    {
      traditional: '人們',
      zhuyin: 'ㄖㄣˊ ㄇㄣ˙',
      pinyin: 'rénmen',
      meaning: '人々',
      example: '人們常常在這裡散步。 (人々はよくここで散歩しています)',
      column: {
        title: '👥 「〜たち」を表す「們 (ㄇㄣ˙)」',
        content: '• <strong>人們 (ㄖㄣˊ ㄇㄣ˙)</strong> は不特定多数の「人々」を指します。<br>• <strong>大家 (ㄉㄚˋ ㄐㄧㄚ)</strong> は「みなさん・みんな」という呼びかけやグループ全体を指すときによく使われます。'
      },
      createdAt: 1797431608000 // 2026/12/16
    },
    {
      traditional: '信',
      zhuyin: 'ㄒㄧㄣˋ',
      pinyin: 'xìn',
      meaning: '手紙',
      example: '我昨天收到一封朋友寄來的信。 (昨日、友達から送られてきた手紙を1通受け取りました)',
      column: {
        title: '✉️ 手紙の量詞は「封 (ㄈㄥ)」',
        content: '• 手紙を数えるときは量詞 <strong>封 (ㄈㄥ / fēng)</strong> を使って「<strong>一封信</strong>（手紙1通）」と言います。<br>• 切手は <strong>郵票 (ㄧㄡˊ ㄆㄧㄠˋ)</strong>、郵便局は <strong>郵局 (ㄧㄡˊ ㄐㄩˊ)</strong> です。'
      },
      createdAt: 1797431607000 // 2026/12/16
    },
    {
      traditional: '板橋',
      zhuyin: 'ㄅㄢˇ ㄑㄧㄠˊ',
      pinyin: 'Bǎnqiáo',
      meaning: '板橋（台湾・新北市の地名）',
      example: '我們週末去板橋逛街吧！ (週末に板橋へ買い物に行こうよ！)',
      column: {
        title: '🚉 新北市の中心「板橋 (Bǎnqiáo)」',
        content: '• 台北のすぐ隣・新北市の中心エリアで、MRT・台鉄・新幹線（高鐵）が乗り入れる大きな駅があります。<br>• 毎年冬に開催される「新北歡樂耶誕城（クリスマスランド）」でも有名です。'
      },
      createdAt: 1797431606000 // 2026/12/16
    },
    {
      traditional: '四合院',
      zhuyin: 'ㄙˋ ㄏㄜˊ ㄩㄢˋ',
      pinyin: 'sìhéyuàn',
      meaning: '四合院（伝統的な中庭付き住宅）',
      example: '這座古蹟是一棟保存得很好的四合院。 (この史跡はとても保存状態の良い四合院です)',
      column: {
        title: '🏮 伝統建築「四合院 (sìhéyuàn)」',
        content: '• 中庭を囲むように東西南北の4方向に建物を配置した伝統的な住宅様式です。<br>• 台湾では3方向に建物を配置した「<strong>三合院 (ㄙㄢ ㄏㄜˊ ㄩㄢˋ)</strong>」も農村部や古蹟として多く見られます。'
      },
      createdAt: 1797431605000 // 2026/12/16
    },
    {
      traditional: '門口',
      zhuyin: 'ㄇㄣˊ ㄎㄡˇ',
      pinyin: 'ménkǒu',
      meaning: 'ドアの前 / 入り口 / 玄関',
      example: '我在學校門口等你喔！ (学校の正門・入り口で待ってるね！)',
      column: {
        title: '🚪 待ち合わせで頻出「門口」',
        content: '• <strong>門 (ㄇㄣˊ)</strong> が「ドア・門」そのものを指すのに対し、<strong>門口 (ㄇㄣˊ ㄎㄡˇ)</strong> は「ドアの付近・入り口」を指します。<br>• 友達と待ち合わせするとき「<strong>我在門口</strong>（入り口にいるよ）」のように日常でよく使います。'
      },
      createdAt: 1797431604000 // 2026/12/16
    },
    {
      traditional: '客廳',
      zhuyin: 'ㄎㄜˋ ㄊㄧㄥ',
      pinyin: 'kètīng',
      meaning: '居間 / リビングルーム',
      example: '大家都在客廳看電視聊天。 (みんなリビングでテレビを見たりおしゃべりしたりしています)',
      column: {
        title: '🛋️ 家の部屋の名前',
        content: '• <strong>客廳 (ㄎㄜˋ ㄊㄧㄥ)</strong>：居間・リビング<br>• <strong>廚房 (ㄔㄨˊ ㄈㄤˊ)</strong>：キッチン / <strong>浴室 (ㄩˋ ㄕˋ)</strong>：バスルーム / <strong>房間 (ㄈㄤˊ ㄐㄧㄢ)</strong>：部屋・寝室'
      },
      createdAt: 1797431603000 // 2026/12/16
    },
    {
      traditional: '住',
      zhuyin: 'ㄓㄨˋ',
      pinyin: 'zhù',
      meaning: '住む / 住んでいる / 泊まる',
      example: '你現在住在台北哪裡？ (あなたは今、台北のどこに住んでいますか？)',
      column: {
        title: '🏠 「住む」も「泊まる」も「住 (ㄓㄨˋ)」',
        content: '• 「どこそこに住んでいる」は <strong>住在〜 (ㄓㄨˋ ㄗㄞˋ 〜)</strong> で表します。<br>• ホテルに「泊まる」ときも <strong>住飯店 (ㄓㄨˋ ㄈㄢˋ ㄉㄧㄢˋ)</strong> のように同じ <strong>住</strong> を使います。'
      },
      createdAt: 1797431602000 // 2026/12/16
    },
    {
      traditional: '吃飯之前',
      zhuyin: 'ㄔ ㄈㄢˋ ㄓ ㄑㄧㄢˊ',
      pinyin: 'chīfàn zhīqián',
      meaning: '食事の前 / ご飯を食べる前',
      example: '吃飯之前要先洗手喔！ (ご飯を食べる前にはまず手を洗おうね！)',
      column: {
        title: '🍚 「〜の前」は「〜之前 / 〜以前」',
        content: '• 動作や時間の後ろに <strong>之前 (ㄓ ㄑㄧㄢˊ)</strong> を付けると「〜の前（に）」になります。<br>• 反対に「食事の後」は <strong>吃飯之後 (ㄔ ㄈㄢˋ ㄓ ㄏㄡˋ)</strong> と言います。'
      },
      createdAt: 1797431601000 // 2026/12/16
    },
    {
      traditional: '手機號碼',
      zhuyin: 'ㄕㄡˇ ㄐㄧ ㄏㄠˋ ㄇㄚˇ',
      pinyin: 'shǒujī hàomǎ',
      meaning: '携帯電話番号（電話番号）',
      example: '請問你的手機號碼是多少？ (すみません、あなたの携帯電話番号は何番ですか？)',
      column: {
        title: '📱 台湾での「電話番号」の聞き方',
        content: '• <strong>手機號碼 (ㄕㄡˇ ㄐㄧ ㄏㄠˋ ㄇㄚˇ)</strong>：携帯電話番号。固定電話を含めた一般的な電話番号は <strong>電話號碼 (ㄉㄧㄢˋ ㄏㄨㄚˋ ㄏㄠˋ ㄇㄚˇ / diànhuà hàomǎ)</strong> と言います。<br>• 台湾では数字の「1」を電話番号で読むとき、聞き間違いを防ぐために <strong>么 (ㄧㄠ / yāo)</strong> と読むこともありますが、日常会話では <strong>一 (ㄧ)</strong> でも通じます。'
      },
      createdAt: 1797430808000 // 2026/12/16
    },
    {
      traditional: '脫',
      zhuyin: 'ㄊㄨㄛ',
      pinyin: 'tuō',
      meaning: '脱ぐ（服・靴・靴下などを）',
      example: '進門的時候請先把鞋子脫掉。 (家に入るときは、まず靴を脱いでください)',
      column: {
        title: '🧥 服も靴も「脫」でOK！',
        content: '• 日本語と同じく、上着・ズボン・靴・靴下など身につけているものを脱ぐときに広く使えます。<br>• 会話では後ろに <strong>掉 (ㄉㄧㄠˋ)</strong> や <strong>下來 (ㄒㄧㄚˋ ㄌㄞˊ)</strong> を付けて「<strong>脫掉 / 脫下來</strong>」と言うのがとても自然です。'
      },
      createdAt: 1797430807000 // 2026/12/16
    },
    {
      traditional: '鞋子',
      zhuyin: 'ㄒㄧㄝˊ ㄗ˙',
      pinyin: 'xiézi',
      meaning: '靴（くつ）',
      example: '這雙鞋子很好看，你在哪裡買的？ (この靴すごく可愛いね、どこで買ったの？)',
      column: {
        title: '👟 靴の量詞は「雙 (ㄕㄨㄤ)」',
        content: '• 左右1足セットの靴を数えるときは量詞 <strong>雙 (ㄕㄨㄤ / shuāng)</strong> を使います（例：<strong>一雙鞋子</strong>＝1足の靴）。<br>• スニーカーは <strong>運動鞋 / 球鞋</strong>、サンダルは <strong>涼鞋</strong>、スリッパは <strong>拖鞋</strong> と言います。'
      },
      createdAt: 1797430806000 // 2026/12/16
    },
    {
      traditional: '褲子',
      zhuyin: 'ㄎㄨˋ ㄗ˙',
      pinyin: 'kùzi',
      meaning: 'ズボン / パンツ',
      example: '這條褲子太長了，可以改短一點嗎？ (このズボンは長すぎます、少し短く直せますか？)',
      column: {
        title: '👖 ズボンの量詞は「條 (ㄊㄧㄠˊ)」',
        content: '• 細長い形状のものに使う量詞 <strong>條 (ㄊㄧㄠˊ / tiáo)</strong> を使って「<strong>一條褲子</strong>」と数えます。<br>• 長ズボンは <strong>長褲</strong>、半ズボン・ショートパンツは <strong>短褲</strong>、ジーンズは <strong>牛仔褲</strong> です。'
      },
      createdAt: 1797430805000 // 2026/12/16
    },
    {
      traditional: '緊',
      zhuyin: 'ㄐㄧㄣˇ',
      pinyin: 'jǐn',
      meaning: 'きつい / ぴっちりしている / 締まっている',
      example: '這件衣服有點緊，有大一點的尺寸嗎？ (この服は少しきついです、もう少し大きいサイズはありますか？)',
      column: {
        title: '🛍️ 試着室で使える「有點緊」',
        content: '• 服や靴のサイズが合わないとき「<strong>有點緊 (少しきつい)</strong>」は買い物で必須のフレーズです！<br>• 反対語の「ゆるい・ぶかぶか」は <strong>鬆 (ㄙㄨㄥ / sōng)</strong> と言います。'
      },
      createdAt: 1797430804000 // 2026/12/16
    },
    {
      traditional: '穿',
      zhuyin: 'ㄔㄨㄢ',
      pinyin: 'chuān',
      meaning: '着る / 履く（服・ズボン・靴などを身につける）',
      example: '今天天氣比較冷，記得多穿一件外套。 (今日は少し寒いので、忘れずに上着をもう1枚着てね)',
      column: {
        title: '👕 「着る」も「履く」もすべて「穿」！',
        content: '• 日本語では「服を着る」「ズボンを履く」「靴を履く」と動詞が変わりますが、台湾華語ではすべて <strong>穿 (ㄔㄨㄢ)</strong> 1つで表せます。<br>• なお、帽子は <strong>戴 (ㄉㄞˋ)</strong>（頭に載せる・メガネや時計などアクセサリー類も <strong>戴</strong>）を使います。'
      },
      createdAt: 1797430803000 // 2026/12/16
    },
    {
      traditional: '摺',
      zhuyin: 'ㄓㄜˊ',
      pinyin: 'zhé',
      meaning: '折る / たたむ（紙や服などを）',
      example: '請把這張紙對摺一下。 (この紙を半分に折ってください)',
      column: {
        title: '📄 「折る・たたむ」は「摺 (ㄓㄜˊ / zhé)」',
        content: '• 紙を折る（<strong>摺紙</strong>）や洗濯物をたたむ（<strong>摺衣服</strong>）ときは <strong>摺 (ㄓㄜˊ / zhé)</strong> を使います。<br>• 「<strong>對摺 (ㄉㄨㄟˋ ㄓㄜˊ)</strong>」で「二つ折りにする（半分に折る）」という意味になります。'
      },
      createdAt: 1797430802000 // 2026/12/16
    },
    {
      traditional: '紙',
      zhuyin: 'ㄓˇ',
      pinyin: 'zhǐ',
      meaning: '紙（かみ）',
      example: '請問你可以給我一張紙嗎？ (すみません、紙を1枚いただけますか？)',
      column: {
        title: '📝 紙の量詞は「張 (ㄓㄤ)」',
        content: '• 薄い平らなものを数える量詞 <strong>張 (ㄓㄤ / zhāng)</strong> を使って「<strong>一張紙</strong>（紙1枚）」と言います。<br>• ティッシュは <strong>衛生紙 (ㄨㄟˋ ㄕㄥ ㄓˇ)</strong> または <strong>面紙 (ㄇㄧㄢˋ ㄓˇ)</strong> と言います。'
      },
      createdAt: 1797430801000 // 2026/12/16
    },
    {
      traditional: '記得',
      zhuyin: 'ㄐㄧˋ ㄉㄜ˙',
      pinyin: 'jìde',
      meaning: '覚えている / 忘れずに〜する（忘れないで）',
      example: '出門前記得帶雨傘，今天下午可能會下雨。 (出かける前に忘れずに傘を持ってね、今日の午後は雨が降るかもしれません)',
      column: {
        title: '🧠 「覚えている」＆「忘れないで！」の万能表現「記得」',
        content: '• <strong>記得 (ㄐㄧˋ ㄉㄜ˙)</strong>：覚えている、記憶している。<br>• 会話で動詞の前に置いて「<strong>記得〜 (忘れずに〜してね / 〜するのを忘れないで)</strong>」という声かけ・アドバイスとして毎日使われます（例：「<strong>記得吃藥 (忘れずに薬飲んでね)</strong>」「<strong>記得聯絡我 (連絡忘れないでね)</strong>」）。<br>• 「忘れる」は「<strong>忘記 (ㄨㄤˋ ㄐㄧˋ)</strong>」。「忘れないで」は「不要忘記」とも言えますが、日常では前向きに「<strong>記得〜</strong>」と言うのがとても自然で好まれます！'
      },
      createdAt: 1793024828000 // 2026/10/26 23:27
    },
    {
      traditional: '帶',
      zhuyin: 'ㄉㄞˋ',
      pinyin: 'dài',
      meaning: '持っていく / 連れていく / 携帯する',
      example: '你有帶悠遊卡和手機嗎？ (悠遊カードとスマホは持った？)',
      column: {
        title: '🎒 「（身につけて）持っていく・連れていく」！重要動詞「帶」',
        content: '• <strong>帶 (ㄉㄞˋ)</strong>：物を持参・携帯する、または人を連れていく。<br>• 「<strong>拿 (手で物を持つ)</strong>」との使い分け：<br>「<strong>拿</strong>」は手で物理的に掴む動作、「<strong>帶</strong>」は身につけたりカバンに入れて持ち歩くニュアンスです。<br>• 人を案内して連れていく時にも使われます（例：「<strong>我帶你去吃好吃的滷肉飯 (美味しいルーローハンのお店へ連れて行ってあげるよ)</strong>」）。<br>• またテイクアウト（持ち帰り）は台湾で「<strong>外帶 (ㄨㄞˋ ㄉㄞˋ)</strong>」と言います！'
      },
      createdAt: 1793024827000 // 2026/10/26 23:27
    },
    {
      traditional: '出門',
      zhuyin: 'ㄔㄨ ㄇㄣˊ',
      pinyin: 'chūmén',
      meaning: '出かける / 外出する',
      example: '我準備要出門了，我們等一下在捷運站見！ (もう出かける準備ができたよ、後でMRTの駅で会おう！)',
      column: {
        title: '🚪 「家を出る・おでかけする」！台湾の日常動詞「出門」',
        content: '• <strong>出 (出る)</strong>＋<strong>門 (ドア・門)</strong>＝家を出る、外出する。<br>• 待ち合わせや日常会話で「<strong>你出門了嗎？ (もう家出た？)</strong>」「<strong>我剛出門 (今家出たところ！)</strong>」のように毎日使われます。<br>• 「遠出・旅行に出る」ことを「<strong>出遠門 (ㄔㄨ ㄩㄢˇ ㄇㄣˊ)</strong>」と言ったり、出かける家族や友人に「<strong>出門小心 (気を付けて行ってらっしゃい)</strong>」と声をかけるのも台湾の定番です。'
      },
      createdAt: 1793024826000 // 2026/10/26 23:27
    },
    {
      traditional: '自我介紹',
      zhuyin: 'ㄗˋ ㄨㄛˇ ㄐㄧㄝˋ ㄕㄠˋ',
      pinyin: 'zìwǒ jièshào',
      meaning: '自己紹介（する）',
      example: '請你先做個簡單的自我介紹。 (まずは簡単な自己紹介をしてください)',
      column: {
        title: '🙋 語学学校や交流会で必須！「自我介紹（自己紹介）」',
        content: '• <strong>自我 (自分自身)</strong>＋<strong>介紹 (紹介する)</strong>＝自己紹介。<br>• 台湾の語学センター（華語中心）や日台交流会、面接などで最初に言われる定番フレーズが「<strong>請做個自我介紹 (自我介紹一下) (自己紹介をしてください)</strong>」です。<br>• 「自己紹介をする」は動詞「<strong>做 (ㄗㄨㄛˋ)</strong>」を伴って「<strong>做自我介紹</strong>」、または「自我介紹」単体を動詞として「<strong>我先自我介紹一下 (まず私から自己紹介します)</strong>」と言います。'
      },
      createdAt: 1793024825000 // 2026/10/26 23:27
    },
    {
      traditional: '媽祖',
      zhuyin: 'ㄇㄚ ㄗㄨˇ',
      pinyin: 'māzǔ',
      meaning: '媽祖（マーズー / 航海・現世利益の女神）',
      example: '許多台灣人每年都會去拜媽祖，祈求平安。 (多くの台湾人が毎年媽祖にお参りして、無病息災・平安を祈願します)',
      column: {
        title: '🏮 台湾人の心の拠り所！海の女神「媽祖（マーズー）」',
        content: '• <strong>媽祖 (ㄇㄚ ㄗㄨˇ)</strong> は、台湾全土で絶大な人気と信仰を集める道教の女神（天上聖母・媽祖婆）。元々は航海安全の守護神ですが、現在では健康・商売・学業などあらゆる願いを叶える身近な神様として親しまれています。<br>• 台湾各地に有名な廟があり、台中・大甲鎮瀾宮、雲林・北港朝天宮、台北・松山慈祐宮などが有名です。<br>• 神様にお参りすることを「<strong>拜拜 (ㄅㄞˋ ㄅㄞ˙)</strong>」または「<strong>拜媽祖</strong>」と言います。'
      },
      createdAt: 1793024824000 // 2026/10/26 23:27
    },
    {
      traditional: '遶境活動',
      zhuyin: 'ㄖㄠˋ ㄐㄧㄥˋ ㄏㄨㄛˊ ㄉㄨㄥˋ',
      pinyin: 'ràojìng huódòng',
      meaning: '巡礼行事 / 神輿の巡行・パレード',
      example: '大甲媽祖遶境是台灣一年一度最熱鬧的宗教活動。 (大甲媽祖の遶境は、台湾で年に一度最も盛り上がる宗教行事です)',
      column: {
        title: '🎆 世界三大宗教行事の1つ！台湾の熱狂「遶境活動」',
        content: '• <strong>遶境 (ㄖㄠˋ ㄐㄧㄥˋ)</strong>（「繞境」とも書きます）：神様が神輿に乗って自らの管轄地域（境）を巡行し、邪気を祓って人々に福と平安をもたらす伝統行事。<br>• 特に旧暦3月（3月〜4月頃）に行われる「<strong>大甲媽祖遶境</strong>」や「<strong>白沙屯媽祖進香</strong>」は数十万人もの人々が何百キロも徒歩で付き従い、「3月瘋媽祖（3月は媽祖で狂熱する）」と言われるほどの国家的熱狂を生みます！<br>• 爆竹（鞭炮）の音、爆音の音楽、沿道でボランティアが食べ物や飲み物を無料で配る「結緣（點心攤）」など、台湾の温かい人情味（人情味）を最も体感できる文化です。'
      },
      createdAt: 1793024823000 // 2026/10/26 23:27
    },
    {
      traditional: '生活',
      zhuyin: 'ㄕㄥ ㄏㄨㄛˊ',
      pinyin: 'shēnghuó',
      meaning: '生活（する） / 暮らし',
      example: '你習慣台灣的生活了嗎？ (台湾の生活にはもう慣れましたか？)',
      column: {
        title: '🏙️ 「暮らし」と「生きる」！基本名詞・動詞「生活」',
        content: '• <strong>生活 (ㄕㄥ ㄏㄨㄛˊ)</strong>：日々の暮らし、生活。<br>• 台湾留学や移住、滞在中に台湾人の友達から必ず聞かれるのが「<strong>你習慣台灣的生活了嗎？ (台湾の生活にはもう慣れた？)</strong>」という気遣いの言葉です。<br>• 「生活費」は「<strong>生活費 (ㄕㄥ ㄏㄨㄛˊ ㄈㄟˋ)</strong>」。「生活の質・ペース」について話す時は「<strong>生活品質</strong>」「<strong>生活步調 (生活のテンポ・ペース)</strong>」と言います。台北は少し速め、台南や台東はゆったりとした「慢活 (スローライフ)」が魅力です。'
      },
      createdAt: 1793024822000 // 2026/10/26 23:27
    },
    {
      traditional: '自由',
      zhuyin: 'ㄗˋ ㄧㄡˊ',
      pinyin: 'zìyóu',
      meaning: '自由（な） / 思いどおりに',
      example: '週末的時候，我喜歡一個人自由自在地到處走走。 (週末のときは、一人で自由気ままにあちこち散歩するのが好きです)',
      column: {
        title: '🕊️ 台湾の誇りと多様性！「自由（自由な）」',
        content: '• <strong>自由 (ㄗˋ ㄧㄡˊ)</strong>：束縛がなく自分の意思で行動できること。<br>• 台湾はアジアで最も言論の自由や多様性（LGBTQ+、表現の自由など）が進んでいる社会として知られています。台北の中正紀念堂前にある巨大な門には「<strong>自由廣場 (ㄗˋ ㄧㄡˊ ㄍㄨㄤˇ ㄔㄤˇ)</strong>」という大きな文字が掲げられています。<br>• 成語として「<strong>自由自在 (ㄗˋ ㄧㄡˊ ㄗˋ ㄗㄞˋ / 自由気ままに)</strong>」も日常でよく使われます。旅行の「個人手配・個人旅行（フリープラン）」は「<strong>自由行 (ㄗˋ ㄧㄡˊ ㄒㄧㄥˊ)</strong>」と言います！'
      },
      createdAt: 1793024821000 // 2026/10/26 23:27
    },
    {
      traditional: '風景',
      zhuyin: 'ㄈㄥ ㄐㄧㄥˇ',
      pinyin: 'fēngjǐng',
      meaning: '風景 / 景色',
      example: '這裡的風景真的很漂亮，隨便拍都像明信片一樣。 (ここの風景は本当に綺麗で、適当に撮ってもまるでポストカードのようです)',
      column: {
        title: '🏞️ 台湾の大自然や名所を満喫！「風景（景色）」',
        content: '• <strong>風景 (ㄈㄥ ㄐㄧㄥˇ)</strong>：景色、自然や街の風景。<br>• 台湾には九份のレトロな街並みや日月潭、花蓮の太魯閣（タロコ）渓谷、阿里山の日の出・雲海など、息をのむ絶景がたくさんあります。「<strong>這裡的風景太美了！ (ここの風景は美しすぎます！)</strong>」と感動を伝える時にぴったりです。<br>• 夜景を見に行くときは「<strong>看夜景 (ㄎㄢˋ ㄧㄝˋ ㄐㄧㄥˇ)</strong>」と言います（台北の象山や陽明山が有名です）。'
      },
      createdAt: 1793024527000 // 2026/10/26 23:22
    },
    {
      traditional: '找',
      zhuyin: 'ㄓㄠˇ',
      pinyin: 'zhǎo',
      meaning: '探す / 見つける / お釣りを渡す (找錢)',
      example: '我在找我的悠遊卡，你有看到嗎？ (悠遊カードを探しているのですが、見かけませんでしたか？)',
      column: {
        title: '🔍 「探す」と、台湾の買い物で必須の「お釣りを返す (找錢)」！',
        content: '• <strong>找 (ㄓㄠˇ)</strong> は「探す」の基本動詞（找人＝人を探す、找手機＝スマホを探す）。見つかった時は結果補語をつけて「<strong>找到了！ (ㄓㄠˇ ㄉㄠˋ ㄌㄜ˙ / 見つかった！)</strong>」と言います。<br>• また台湾のお店・夜市・タクシーで必ず耳にするのが「お釣りを渡す」という意味の「<strong>找錢 (ㄓㄠˇ ㄑㄧㄢˊ)</strong>」です！「<strong>找你五十塊 (50元のお釣りです)</strong>」のように日常で毎日使われます（🇨🇳 大陸でも同様）。'
      },
      createdAt: 1793024526000 // 2026/10/26 23:22
    },
    {
      traditional: '來，開動了',
      zhuyin: 'ㄌㄞˊ ， ㄎㄞ ㄉㄨㄥˋ ㄌㄜ˙',
      pinyin: 'lái, kāidòng le',
      meaning: 'さあ、食べましょう！ / いただきます！（食事開始の合図）',
      example: '菜都上齊了，大家來，開動了！ (料理が全部揃いましたよ、みなさんさあ、食べましょう！)',
      column: {
        title: '🥢 「いただきます！」の合図！「來，開動了（さあ食べましょう）」',
        content: '• 台湾華語（中国語）には日本語の「いただきます」に1対1で完全一致する決まり文句はありませんが、食事を始める時の合図として「<strong>開動 (ㄎㄞ ㄉㄨㄥˋ)</strong>」が広く使われます。<br>• テーブルに料理が揃った時に「<strong>來，開動了！</strong>」や「<strong>大家開動囉！ (ㄎㄞ ㄉㄨㄥˋ ㄌㄨㄛ˙)</strong>」と声をかけることで、「さあ食べよう！」「いただきます！」のニュアンスになります。<br>• もてなす側やお店の人は「<strong>趁熱吃 (ㄔㄣˋ ㄖㄜˋ ㄔ / 温かいうちに食べてね)</strong>」や「<strong>慢慢吃 / 慢用 (ごゆっくりどうぞ)</strong>」と声をかけるのが台湾のあたたかい定番文化です。'
      },
      createdAt: 1793024525000 // 2026/10/26 23:22
    },
    {
      traditional: '拿',
      zhuyin: 'ㄋㄚˊ',
      pinyin: 'ná',
      meaning: '持つ / 手に取る / 持ってくる・持っていく',
      example: '這個行李箱有點重，我幫你拿吧。 (このスーツケースは少し重いので、私が持ってあげるよ)',
      column: {
        title: '✋ 手で物を持つ・取る！超頻出動詞「拿」',
        content: '• <strong>拿 (ㄋㄚˊ)</strong>：手で持つ、手に取る。<br>• 台湾の日常生活で最もよく使われる動詞の1つで、方向補語と組み合わせて「<strong>拿來 (ㄋㄚˊ ㄌㄞˊ / こっちに持ってきて)</strong>」「<strong>拿去 (ㄋㄚˊ ㄑㄩˋ / 持っていって)</strong>」とよく言います。<br>• 荷物を持ってほしい時は「<strong>請幫我拿一下 (ちょっとこれ持ってて)</strong>」、お店や屋台でセルフサービスの時は「<strong>需要餐具請自己拿 (食器はご自分で取ってください)</strong>」と案内されます。'
      },
      createdAt: 1793024524000 // 2026/10/26 23:22
    },
    {
      traditional: '鑰匙',
      zhuyin: 'ㄧㄠˋ ㄕ˙',
      pinyin: 'yàoshi',
      meaning: '鍵（キー）',
      example: '出門前記得帶鑰匙，不要把自己鎖在門外了！ (出かける前に鍵を持つのを忘れないで、締め出されないようにね！)',
      column: {
        title: '🔑 ホテルや日常で必須！「鑰匙（鍵）」',
        content: '• <strong>鑰匙 (ㄧㄠˋ ㄕ˙)</strong>：部屋や乗り物、ロッカーなどの「鍵（キー）」。<br>• ホテルや民宿で「<strong>房間鑰匙 (部屋の鍵)</strong>」「<strong>車鑰匙 (車のキー)</strong>」。フロントに預ける時は「<strong>寄放鑰匙 (ㄐㄧˋ ㄈㄤˋ ㄧㄠˋ ㄕ˙)</strong>」、返す時は「<strong>還鑰匙 (ㄏㄨㄢˊ ㄧㄠˋ ㄕ˙)</strong>」と言います。<br>• ※近年はカードキーも普及しており、カードキーのことは「<strong>房卡 (ㄈㄤˊ ㄎㄚˇ)</strong>」や「<strong>感應卡 (ㄍㄢˇ ㄧㄥˋ ㄎㄚˇ)</strong>」と呼びます。'
      },
      createdAt: 1793024523000 // 2026/10/26 23:22
    },
    {
      traditional: '換',
      zhuyin: 'ㄏㄨㄢˋ',
      pinyin: 'huàn',
      meaning: '交換する / 取り替える / 両替する / 乗り換える',
      example: '我們可以換一下座位嗎？我想看窗外的風景。 (席を交換してもらえますか？窓の外の風景を見たいんです)',
      column: {
        title: '🔄 両替・乗り換え・交換！万能動詞「換」',
        content: '• <strong>換 (ㄏㄨㄢˋ)</strong>：交換する、取り替える。<br>• 台湾旅行・生活で大活躍する万能動詞です：<br>① <strong>両替する</strong>：「<strong>換錢 (ㄏㄨㄢˋ ㄑㄧㄢˊ)</strong>」「<strong>用日幣換台幣 (日本円を台湾ドルに両替する)</strong>」<br>② <strong>乗り換える</strong>：「<strong>在台北車站換捷運 (台北駅でMRTに乗り換える)</strong>」「<strong>換車 (乗り換え)</strong>」<br>③ <strong>交換する</strong>：「<strong>換名片 (名刺交換)</strong>」「<strong>換座位 (席を代わる)</strong>」「<strong>換衣服 (着替える)</strong>」。'
      },
      createdAt: 1793024522000 // 2026/10/26 23:22
    },
    {
      traditional: '名片',
      zhuyin: 'ㄇㄧㄥˊ ㄆㄧㄢˋ',
      pinyin: 'míngpiàn',
      meaning: '名刺',
      example: '這是我的名片，請多指教。 (これは私の名刺です、どうぞよろしくお願いします)',
      column: {
        title: '📇 ビジネスや挨拶の必須アイテム！「名片（名刺）」',
        content: '• <strong>名 (名前)</strong>＋<strong>片 (カード・薄い札)</strong>＝名刺。<br>• 名刺を渡す時は「<strong>遞名片 (ㄉㄧˋ ㄇㄧㄥˊ ㄆㄧㄢˋ)</strong>」または「<strong>給名片</strong>」、名刺を交換する時は「<strong>交換名片 (ㄐㄧㄠ ㄏㄨㄢˋ ㄇㄧㄥˊ ㄆㄧㄢˋ)</strong>」と言います。<br>• 台湾でも名刺を渡す・受け取る時は両手を添えるのが丁寧なマナーです。「<strong>這是我的名片，請多指教 (私の名刺です、よろしくお願いします)</strong>」と笑顔で挨拶しましょう。'
      },
      createdAt: 1793024521000 // 2026/10/26 23:22
    },
    {
      traditional: '站',
      zhuyin: 'ㄓㄢˋ',
      pinyin: 'zhàn',
      meaning: '立つ / 立ち上がる / 駅・停留所',
      example: '捷運裡人很多，我們站一下吧。 (MRTの中は人が多いので、少し立っていましょう)',
      column: {
        title: '🚇 「立つ」と「駅」！台湾生活の必須漢字「站」',
        content: '• <strong>站</strong> 単体で「立つ」という動作を表します（例：「<strong>站起來 (ㄓㄢˋ ㄑㄧˇ ㄌㄞˊ / 立ち上がる)</strong>」）。<br>• また名詞として「駅・停留所」を表す超重要単語でもあります！「<strong>捷運站 (MRTの駅)</strong>」「<strong>公車站 (バス停)</strong>」「<strong>台北車站 (台北駅)</strong>」のように日常で毎日目にします（🇨🇳 大陸でも「站」）。'
      },
      createdAt: 1792421805000 // 2026/10/19 23:56
    },
    {
      traditional: '船',
      zhuyin: 'ㄔㄨㄢˊ',
      pinyin: 'chuán',
      meaning: '船 / ボート / フェリー',
      example: '我們坐船去旗津吃海鮮吧！ (船に乗って旗津へ海鮮を食べに行きましょう！)',
      column: {
        title: '🚢 台湾旅行で乗る「坐船」！淡水の渡し船や旗津フェリー',
        content: '• <strong>船</strong>：舟・船全般。船に乗ることは「<strong>坐船 (ㄗㄨㄛˋ ㄔㄨㄢˊ)</strong>」または「<strong>搭船 (ㄉㄚ ㄔㄨㄢˊ)</strong>」と言います。<br>• 台湾では台北・淡水から八里への渡し船や、高雄・鼓山から旗津へ渡る「<strong>旗津輪渡 (フェリー)</strong>」、離島（緑島・小琉球・澎湖など）への高速船など、手軽に船旅を楽しめるスポットがたくさんあります！'
      },
      createdAt: 1792421804000 // 2026/10/19 23:56
    },
    {
      traditional: '大聲',
      zhuyin: 'ㄉㄚˋ ㄕㄥ',
      pinyin: 'dàshēng',
      meaning: '大声（で） / （声や音が）大きい',
      example: '不好意思，可以請你說大聲一點嗎？ (すみません、もう少し大きな声で話してもらえますか？)',
      column: {
        title: '📢 リスニングで超役立つ！「大聲一點（もう少し大きな声で）」',
        content: '• <strong>大 (大きい)</strong>＋<strong>聲 (声・音)</strong>＝大声、音が大きい。<br>• 相手の声が小さくて聞き取れなかった時に「<strong>請大聲一點 (ㄑㄧㄥˇ ㄉㄚˋ ㄕㄥ ㄧˋ ㄉㄧㄢˇ / もう少し大きな声でお願いします)</strong>」と言えると会話がぐっとスムーズになります！<br>• 反対に「小声（で）」は「<strong>小聲 (ㄒㄧㄠˇ ㄕㄥ)</strong>」。図書館やMRT車内で「小聲一點（静かに・声を小さくして）」と注意を促す時にも使われます。'
      },
      createdAt: 1792421803000 // 2026/10/19 23:56
    },
    {
      traditional: '寫',
      zhuyin: 'ㄒㄧㄝˇ',
      pinyin: 'xiě',
      meaning: '書く / 記入する',
      example: '請在這裡寫你的名字和電話。 (ここにあなたの名前と電話番号を書いてください)',
      column: {
        title: '✍️ 伝票記入や手続きで必須！「寫（書く）」',
        content: '• <strong>寫</strong>：文字や書類を書く、記述する。<br>• 台湾の食堂（小吃店）では、自分で紙のメニューに正の字や数字を書き込む「<strong>填單 / 劃單</strong>」スタイルが主流です。「<strong>請寫在這裡 (ここに書いてください)</strong>」とよく言われます。<br>• 「書く」を表す繁体字「<strong>寫</strong>」は、簡体字の「写」と形が少し異なるので書き方に注目してみましょう！'
      },
      createdAt: 1792421802000 // 2026/10/19 23:56
    },
    {
      traditional: '太極拳',
      zhuyin: 'ㄊㄞˋ ㄐㄧˊ ㄑㄩㄢˊ',
      pinyin: 'tàijíquán',
      meaning: '太極拳',
      example: '每天早上，公園裡都有人在打太極拳。 (毎朝、公園の中では誰かが太極拳をしています)',
      column: {
        title: '🥋 台湾の朝の風物詩！公園で「打太極拳」',
        content: '• 太極拳をする動詞には「<strong>打 (ㄉㄚˇ)</strong>」を使い、「<strong>打太極拳 (ㄉㄚˇ ㄊㄞˋ ㄐㄧˊ ㄑㄩㄢˊ)</strong>」と言います。<br>• 台湾の朝の公園（中正紀念堂や二二八和平公園など）を散歩すると、ゆったりと音楽に合わせて太極拳を楽しむおじいちゃんやおばあちゃんの姿がたくさん見られます！<br>• 健康と長寿の秘訣として、台湾の幅広い世代に親しまれている伝統文化です。'
      },
      createdAt: 1792421801000 // 2026/10/19 23:56
    },
    {
      traditional: '多久',
      zhuyin: 'ㄉㄨㄛ ㄐㄧㄡˇ',
      pinyin: 'duōjiǔ',
      meaning: 'どのくらい / どれくらい（の時間）',
      example: '從這裡到台北車站要多久？ (ここから台北駅までどのくらいかかりますか？)',
      column: {
        title: '⏱️ 時間の長さを尋ねる万能疑問詞「多久」！',
        content: '• <strong>多 (どれほど)</strong>＋<strong>久 (時間が長い)</strong>＝どれくらいの時間、どのくらい。<br>• 所要時間を聞く際の最重要フレーズ「<strong>要多久？ (ㄧㄠˋ ㄉㄨㄛ ㄐㄧㄡˇ / どれくらいかかる？)</strong>」は台湾旅行で毎日使えます！<br>• 「多久一次？ (どのくらいの頻度で？)」「等多久？ (どのくらい待つ？)」などの応用も簡単です（🇨🇳 大陸でも「多久」）。'
      },
      createdAt: 1792421545000 // 2026/10/19 23:52
    },
    {
      traditional: '走路',
      zhuyin: 'ㄗㄡˇ ㄌㄨˋ',
      pinyin: 'zǒulù',
      meaning: '歩く / 徒歩で行く',
      example: '捷運站很近，走路五分鐘就到了。 (MRTの駅はとても近くて、歩いて5分で着きます)',
      column: {
        title: '🚶 移動手段の基本「走路」と台湾の街歩き！',
        content: '• <strong>走 (行く・歩く)</strong>＋<strong>路 (道)</strong>＝歩く、徒歩で行く。<br>• 交通手段として「徒歩で行く」と言いたいときは「<strong>走路去 (ㄗㄡˇ ㄌㄨˋ ㄑㄩˋ)</strong>」と表現します。<br>• 台湾の街並みには雨や強い日差しを避けるアーケード状の歩道「<strong>騎樓 (ㄑㄧˊ ㄌㄡˊ)</strong>」があり、雨の日でも快適に「走路」を楽しめます！'
      },
      createdAt: 1792421544000 // 2026/10/19 23:52
    },
    {
      traditional: '山豬',
      zhuyin: 'ㄕㄢ ㄓㄨ',
      pinyin: 'shānzhū',
      meaning: 'イノシシ / 野生イノシシ',
      example: '原住民部落有烤山豬肉，非常好吃！ (原住民族の村にはイノシシの炭火焼き肉があって、とても美味しいです！)',
      column: {
        title: '🐗 台湾名物グルメ「烤山豬肉」と先住民族文化！',
        content: '• <strong>山 (山)</strong>＋<strong>豬 (豚)</strong>＝イノシシ（山にいる豚＝イノシシ）。<br>• 台湾の夜市や烏来（ウーライ）、花蓮・台東などの原住民（先住民族）エリアで絶対に外せない大人気グルメが「<strong>烤山豬肉 (ㄎㄠˇ ㄕㄢ ㄓㄨ ㄖㄡˋ / 焼きイノシシ肉)</strong>」です！<br>• 噛みごたえがあって旨みたっぷりの豚バラ肉のような味わいで、ニンニクや特製スパイスをつけていただきます（🇨🇳 大陸では「野豬 / yězhū」と呼ぶのが一般的）。'
      },
      createdAt: 1792421543000 // 2026/10/19 23:52
    },
    {
      traditional: '跑',
      zhuyin: 'ㄆㄠˇ',
      pinyin: 'pǎo',
      meaning: '走る / 駆ける',
      example: '快點跑，公車要來了！ (早く走って、バスが来ちゃう！)',
      column: {
        title: '🏃 「跑」と「跑步」！台湾のスポーツ文化と日常表現',
        content: '• <strong>跑</strong> 単体で「走る」という動詞。ジョギングやランニング運動そのものは「<strong>跑步 (ㄆㄠˇ ㄅㄨˋ)</strong>」と言います。<br>• また、台湾では色々な役所や店舗などを手続きのために駆け回ることを「<strong>跑流程 (手続きを回る)</strong>」や「<strong>到處跑 (あちこち駆け回る)</strong>」と表現します。<br>• 台湾では夜涼しくなってから中正紀念堂や公園の周りをランニング（夜跑）する人が大勢います！'
      },
      createdAt: 1792421542000 // 2026/10/19 23:52
    },
    {
      traditional: '進來',
      zhuyin: 'ㄐㄧㄣˋ ㄌㄞˊ',
      pinyin: 'jìnlái',
      meaning: '入ってくる / お入りください',
      example: '外面很熱，快點進來吹冷氣！ (外はとても暑いから、早く入って冷房で涼んで！)',
      column: {
        title: '🚪 方向補語「進來」と親切な台湾のおもてなし！',
        content: '• <strong>進 (入る)</strong>＋<strong>來 (来る)</strong>＝（話者の方へ）入ってくる。<br>• お店や友達の家で「どうぞ中へお入りください」と招かれるときは「<strong>請進 (ㄑㄧㄥˇ ㄐㄧˋ)</strong>」や「<strong>請進來！ (ㄑㄧㄥˇ ㄐㄧㄣˋ ㄌㄞˊ)</strong>」と温かく迎えてくれます。<br>• 台湾の人のフレンドリーなおもてなしの心を感じる頻出日常表現です（🇨🇳 大陸でも同様）。'
      },
      createdAt: 1792421541000 // 2026/10/19 23:52
    },
    {
      traditional: '出去',
      zhuyin: 'ㄔㄨ ㄑㄩˋ',
      pinyin: 'chūqù',
      meaning: '出ていく / 外出する / 出かける',
      example: '今天天氣很好，我們出去走走吧！ (今日はとても天気がいいから、外に出て散歩しよう！)',
      column: {
        title: '🌤️ 「出去」と休日の定番お出かけフレーズ「出去玩」！',
        content: '• <strong>出 (出る)</strong>＋<strong>去 (行く)</strong>＝（話者から離れて外へ）出ていく、出かける。<br>• 台湾で「週末遊びに行こうよ！」と誘う時の超定番フレーズは「<strong>我們週末出去玩吧！ (ㄨㄛˇ ˙ㄇㄣ ㄓㄡ ㄇㄛˋ ㄔㄨ ㄑㄩˋ ㄨㄢˊ ˙ㄅㄚ)</strong>」です。<br>• 「散歩する・ぶらぶらする」は「<strong>出去走走 (ㄔㄨ ㄑㄩˋ ㄗㄡˇ ㄗㄡˇ)</strong>」と言います。'
      },
      createdAt: 1792421540000 // 2026/10/19 23:52
    },
    {
      traditional: '冷氣',
      zhuyin: 'ㄌㄥˇ ㄑㄧˋ',
      pinyin: 'lěngqì',
      meaning: '冷房 / エアコン / クーラー',
      example: '外面好熱，我們進去吹冷氣吧！ (外はとても暑いから、中に入って冷房で涼もう！)',
      column: {
        title: '❄️ 台湾の強烈な「冷氣（クーラー）」と「吹冷氣」カルチャー！',
        content: '• <strong>冷 (冷たい)</strong>＋<strong>氣 (気・空気)</strong>＝冷房、クーラー、エアコン。<br>• 台湾ではエアコン（冷房）のことを一般に「<strong>冷氣 (ㄌㄥˇ ㄑㄧˋ)</strong>」と呼びます（🇨🇳 大陸では「空調 / kōngtiáo」と言うのが一般的）。<br>• 台湾のMRT、バス、カフェ、レストランは「<strong>冷氣超冷！ (クーラーがめちゃくちゃ寒い！)</strong>」ことで有名です。夏でもカーディガンなどの羽織りもの（薄外套）を持ち歩くのが台湾通！<br>• 定番表現：「<strong>開冷氣 (ㄎㄞ ㄌㄥˇ ㄑㄧˋ / クーラーをつける)</strong>」「<strong>關冷氣 (ㄍㄨㄢ ㄌㄥˇ ㄑㄧˋ / クーラーを消す)</strong>」「<strong>吹冷氣 (ㄔㄨㄟ ㄌㄥˇ ㄑㄧˋ / クーラーに当たる・涼む)</strong>」。'
      },
      createdAt: 1792421100000 // 2026/10/19 23:45
    },
    {
      traditional: '留學',
      zhuyin: 'ㄌㄧㄡˊ ㄒㄩㄝˊ',
      pinyin: 'liúxué',
      meaning: '留学する / 留学',
      example: '他打算明年去台灣留學。 (彼は来年台湾に留学する予定です)',
      column: {
        title: '🎓 台湾での中国語留学「學華語」と「留學」！',
        content: '• <strong>留 (留まる)</strong>＋<strong>學 (学ぶ)</strong>＝留学する。<br>• 台湾の大学付属語学センター（師範大学の国語教学中心など）には、世界中から多くの人が台湾華語を学びに集まります。<br>• 台湾では語学留学することを「<strong>學華語 (ㄒㄩㄝˊ ㄏㄨㄚˊ ㄧㄩˇ / 華語を学ぶ)</strong>」ともよく表現します（🇨🇳 大陸でも「留學」）。'
      },
      createdAt: 1791907084000 // 2026/10/14 00:58
    },
    {
      traditional: '爬山',
      zhuyin: 'ㄆㄚˊ ㄕㄢ',
      pinyin: 'páshān',
      meaning: '登山をする / 山登りをする / ハイキングをする',
      example: '週末我們一起去爬象山吧！ (週末、一緒に象山に登りに行きましょう！)',
      column: {
        title: '⛰️ 台北の絶景・象山ハイクと台湾の「爬山」カルチャー！',
        content: '• <strong>爬 (よじ登る・はう)</strong>＋<strong>山 (山)</strong>＝山登り、ハイキング、登山。<br>• 台湾は島全体が山がちで自然が豊かなため、週末に「爬山」を楽しむ人がとても多いです！<br>• 特に台北101の絶景が一望できる「<strong>象山 (ㄒㄧㄤˋ ㄕㄢ)</strong>」は、MRT駅からすぐ登れる超人気ハイキングスポットです（🇨🇳 大陸でも「爬山」）。'
      },
      createdAt: 1791907083000 // 2026/10/14 00:58
    },
    {
      traditional: '笑',
      zhuyin: 'ㄒㄧㄠˋ',
      pinyin: 'xiào',
      meaning: '笑う / 微笑む / あざ笑う',
      example: '聽了他的話，大家都笑了。 (彼の話を聞いて、みんな笑いました)',
      column: {
        title: '😄 「笑」と台湾のネットスラング・日常表現「超好笑」！',
        content: '• <strong>笑 (笑う)</strong>：嬉しいとき・楽しいときに笑う。<br>• 台湾の若者や日常会話・SNSで「めっちゃウケる！面白すぎる！」と言うときは、「<strong>超好笑！ (ㄔㄠ ㄏㄠˇ ㄒㄧㄠˋ)</strong>」や「<strong>笑死 (ㄒㄧㄠˋ ㄙˇ)</strong>」が超定番の鉄板スラングです！<br>• また「笑顔・微笑み」は「<strong>微笑 (ㄨㄟˊ ㄒㄧㄠˋ)</strong>」と表現します。'
      },
      createdAt: 1791907082000 // 2026/10/14 00:58
    },
    {
      traditional: '寒假',
      zhuyin: 'ㄏㄢˊ ㄐㄧㄚˋ',
      pinyin: 'hánjià',
      meaning: '冬休み',
      example: '寒假的時候，我想去台南玩。 (冬休みのとき、台南へ遊びに行きたいです)',
      column: {
        title: '❄️ 台湾の学校制度と「寒假（冬休み）」「暑假（夏休み）」！',
        content: '• <strong>寒 (寒い)</strong>＋<strong>假 (休暇・休み)</strong>＝冬休み。<br>• 台湾の学校は秋（9月）入学の2学期制のため、1月〜2月の旧正月（春節）前後に約3〜4週間の「<strong>寒假 (ㄏㄢˊ ㄐㄧㄚˋ)</strong>」があります。<br>• 反対の「夏休み」は「<strong>暑假 (ㄕㄨˇ ㄐㄧㄚˋ)</strong>」。「休みに入る」は「<strong>放寒假 / 放假 (ㄈㄤˋ ㄐㄧㄚˋ)</strong>」と言います（🇨🇳 大陸でも「寒假」）。'
      },
      createdAt: 1791907081000 // 2026/10/14 00:58
    },
    {
      traditional: '運動鞋',
      zhuyin: 'ㄩㄣˋ ㄉㄨㄥˋ ㄒㄧㄝˊ',
      pinyin: 'yùndòngxié',
      meaning: 'スニーカー / 運動靴',
      example: '今天穿運動鞋走路很舒服。 (今日スニーカーを履いて歩くのはとても楽／快適です)',
      column: {
        title: '👟 台湾歩きに必須！「運動鞋（スニーカー・運動靴）」と「布鞋」',
        content: '• <strong>運動 (スポーツ)</strong>＋<strong>鞋 (靴)</strong>＝スニーカー、運動靴。<br>• 台湾の夜市巡りや観光、MRTでの移動には履き慣れた「<strong>運動鞋 (ㄩㄣˋ ㄉㄨㄥˋ ㄒㄧㄝˊ)</strong>」がベスト！<br>• カジュアルなキャンバススニーカーなどは「<strong>布鞋 (ㄅㄨˋ ㄒㄧㄝˊ)</strong>」、靴全般は「<strong>鞋子 (ㄒㄧㄝˊ ˙ㄗ)</strong>」と呼びます（🇨🇳 大陸でも同様）。'
      },
      createdAt: 1791906725000 // 2026/10/14 00:52
    },
    {
      traditional: '高興',
      zhuyin: 'ㄍㄠ ㄒㄧㄥˋ',
      pinyin: 'gāoxìng',
      meaning: 'うれしい / 喜ばしい / 楽しい',
      example: '認識你很高興！ (あなたとお知り合いになれてとても嬉しいです！)',
      column: {
        title: '😊 出会いの定番挨拶「很高興認識你」と「開心」の違い！',
        content: '• <strong>高 (高い)</strong>＋<strong>興 (興味・興奮・気分)</strong>＝うれしい、上機嫌である。<br>• 自己紹介の結び言葉「<strong>很高興認識你 (ㄏㄣˇ ㄍㄠ ㄒㄧㄥˋ ㄖㄣˋ ㄕ˙ ㄋㄧˇ / はじめまして、お会いできて光栄です)</strong>」は鉄板の挨拶フレーズ！<br>• 日常会話で「楽しい！嬉しい！」と言うときは、台湾現地では「<strong>開心 (ㄎㄞ ㄒㄧㄣ)</strong>」も非常によく使われます（例: 今天玩得很開心！）。'
      },
      createdAt: 1791906724000 // 2026/10/14 00:52
    },
    {
      traditional: '有趣',
      zhuyin: 'ㄧㄡˇ ㄑㄩˋ',
      pinyin: 'yǒuqù',
      meaning: '面白い / 興味深い',
      example: '這部電影很有趣！ (この映画はとても面白いです！)',
      column: {
        title: '💡 「有趣」と台湾で超頻出の「好玩」「有意思」！',
        content: '• <strong>有 (ある)</strong>＋<strong>趣 (面白み・味わい)</strong>＝面白い、興味深い。<br>• 内容や話題が知的に興味深いときは「<strong>有趣 (ㄧㄡˇ ㄑㄩˋ)</strong>」や「<strong>有意思 (ㄧㄡˇ ㄧˋ ˙ㄙ)</strong>」を使います。<br>• なお、ゲームや観光スポット、アクティビティが「（体験として）楽しい・面白い」ときは、台湾では圧倒的に「<strong>好玩 (ㄏㄠˇ ㄨㄢˊ)</strong>」が好まれます（例: 台灣很好玩！）。'
      },
      createdAt: 1791906723000 // 2026/10/14 00:52
    },
    {
      traditional: '認識',
      zhuyin: 'ㄖㄣˋ ㄕ˙',
      pinyin: 'rènshi',
      meaning: '知っている / 見覚えがある / 知り合う (人や文字を見知っている)',
      example: '你認識那位先生嗎？ (あの男の方をご存知ですか？)',
      column: {
        title: '🤝 人や文字を「知っている」を表す「認識」と「知道」の使い分け！',
        content: '• <strong>認 (見分ける)</strong>＋<strong>識 (見識・識別する)</strong>＝知っている、見知っている。<br>• <strong>使い分けの重要ポイント</strong>：<br>  - 「<strong>認識</strong>」：人と知り合いである、顔・名前を見知っている、漢字や文字を認識できる（例: 我認識他 / 我認識注音符號）。<br>  - 「<strong>知道</strong>」：情報・知識・事実を知っている（例: 我知道這件事 / 知道在哪裡）。'
      },
      createdAt: 1791906722000 // 2026/10/14 00:52
    },
    {
      traditional: '懂',
      zhuyin: 'ㄉㄨㄥˇ',
      pinyin: 'dǒng',
      meaning: 'わかる / 理解する / 通じる',
      example: '請問，你懂英文嗎？ (すみません、英語は分かりますか／通じますか？)',
      column: {
        title: '🎯 「聽懂（聞いて分かる）」と「了解」「明白」の使い分け！',
        content: '• <strong>懂 (理解する・通じる)</strong>：意味や仕組みを深く理解している状態。<br>• 語学や会話で最も多用するのが可能補語・結果補語の「<strong>聽懂 (ㄊㄧㄥ ㄉㄨㄥˇ / 聞いて理解できる)</strong>」「<strong>聽不懂 (ㄊㄧㄥ ˙ㄅㄨ ㄉㄨㄥˇ / 聞き取れない・分からない)</strong>」です！<br>• 台湾旅行で言葉が分からないときは「<strong>我聽不懂中文 (私は中国語が分かりません)</strong>」と言えば親切にサポートしてもらえます。'
      },
      createdAt: 1791906721000 // 2026/10/14 00:52
    },
    {
      traditional: '離',
      zhuyin: 'ㄌㄧˊ',
      pinyin: 'lí',
      meaning: '〜から (距離・時間の間隔を表す) / 離れる',
      example: '我家離捷運站很近。 (私の家はMRTの駅からとても近いです)',
      column: {
        title: '📍 距離や時間を表す前置詞「離（〜から）」！',
        content: '• <strong>A 離 B ＋ 形容詞</strong>：「AはBから〜だ」。例えば「<strong>我家離捷運站很近</strong>（私の家はMRTの駅からとても近い）」や「<strong>離這裡很遠</strong>（ここからとても遠い）」。<br>• 台湾旅行でも「<strong>這裡離夜市有多遠？</strong>（ここから夜市までどのくらい離れていますか？）」のように、目的地までの距離や所要時間を尋ねる際に欠かせない最重要表現です！<br>• 🇨🇳 大陸でも同様に「離（简: 离）」を使います（起点の「從（从）」との使い分け：場所の隔たり・距離には「離」）。'
      },
      createdAt: 1791814805000 // 2026/10/12 23:20
    },
    {
      traditional: '舒服',
      zhuyin: 'ㄕㄨ ˙ㄈㄨ',
      pinyin: 'shūfu',
      meaning: '体の調子が良い / 心地よい / 気分が良い / 楽である',
      example: '睡飽之後，身體舒服多了。 (たっぷり寝た後、体の調子がだいぶ良くなりました)',
      column: {
        title: '✨ 体調や心地よさを表す万能単語「舒服（体の調子が良い・心地よい）」！',
        content: '• <strong>舒 (伸びやか・ゆったり)</strong>＋<strong>服 (なじむ・服する)</strong>＝心地よい、楽である、体調が良い。<br>• 台湾華語で「体調」の良し悪しを言うときは「<strong>身體很舒服</strong>（体の調子が良い・スッキリしている）」、「<strong>身體不舒服</strong>（体調が悪い・具合が悪い）」のように「舒服」を使うのが最も自然で定番です。<br>• また、台湾マッサージ（按摩）を受けて「<strong>好舒服！</strong>（すごく気持ちいい！）」と言ったり、風が涼しくて「<strong>很舒服</strong>（心地いい）」と言ったり、心身がリラックスした状態全般に使えます（🇨🇳 大陸でも「舒服」）。'
      },
      createdAt: 1791814804000 // 2026/10/12 23:20
    },
    {
      traditional: '眼睛',
      zhuyin: 'ㄧㄢˇ ㄐㄧㄥ',
      pinyin: 'yǎnjing',
      meaning: '目 / 瞳',
      example: '看電腦太久，眼睛很酸。 (パソコンを長く見すぎて、目が疲れました／しょぼしょぼします)',
      column: {
        title: '👀 「眼睛（目）」と「眼鏡（めがね）」の発音・声調の違いに注意！',
        content: '• <strong>眼睛 (ㄧㄢˇ ㄐㄧㄥ / yǎnjing)</strong>：目、瞳（第3声＋第1声/軽声）。<br>• <strong>眼鏡 (ㄧㄢˇ ㄐㄧㄥˋ / yǎnjìng)</strong>：めがね（第3声＋第4声）。<br>• 台湾華語でも漢字と声調がそっくりで、学習者が聞き間違え・言い間違えやすい定番ペアです！<br>• 目が疲れた・しょぼしょぼするときは台湾で「<strong>眼睛很酸 (ㄧㄢˇ ㄐㄧㄥ ㄏㄣˇ ㄙㄨㄢ)</strong>」と表現します（酸＝筋肉痛やだるさ・しょぼしょぼ。🇨🇳 大陸では「眼睛酸/眼睛累」）。'
      },
      createdAt: 1791814803000 // 2026/10/12 23:20
    },
    {
      traditional: '覺得',
      zhuyin: 'ㄐㄩㄝˊ ㄉㄜ˙',
      pinyin: 'juéde',
      meaning: '〜と思う / 感じる',
      example: '我覺得這家牛肉麵很好吃。 (私はこの店の牛肉麺がとても美味しいと思います)',
      column: {
        title: '💭 自分の意見や感想を伝える超重要動詞「覺得（〜と思う）」！',
        content: '• <strong>覺 (感じる・覚る)</strong>＋<strong>得 (〜と得る)</strong>＝〜と思う、〜と感じる。<br>• 「<strong>我覺得〜（私は〜と思う）</strong>」は、感想・考え・体調を伝えるときに日常で何度も使う最重要フレーズです！<br>• 例: 「<strong>我覺得很棒！</strong>（すごく素敵だと思います！）」「<strong>我覺得有點冷</strong>（少し寒いと感じます）」。<br>• 相手の意見を聞く「<strong>你覺得呢？ (ㄋㄧˇ ㄐㄩㄝˊ ㄉㄜ˙ ㄋㄜ˙ / あなたはどう思いますか？)</strong>」も相づちや会話で超頻出です（🇨🇳 大陸でも「覺得 / 简: 觉得」）。'
      },
      createdAt: 1791814802000 // 2026/10/12 23:20
    },
    {
      traditional: '開會',
      zhuyin: 'ㄎㄞ ㄏㄨㄟˋ',
      pinyin: 'kāihuì',
      meaning: '会議をする / ミーティングを開く',
      example: '我們下午兩點要開會。 (私たちは午後の2時に会議があります／会議をします)',
      column: {
        title: '💼 ビジネスや日常で必須の「開會（会議をする・打ち合わせをする）」！',
        content: '• <strong>開 (開く・始める)</strong>＋<strong>會 (集まり・会議)</strong>＝会議を開く、ミーティングをする。<br>• 台湾のオフィスや日常でも「<strong>他在開會 (ㄊㄚ ㄗㄞˋ ㄎㄞ ㄏㄨㄟˋ / 彼は今会議中です)</strong>」や「<strong>等一下要開會 (ㄉㄥˇ ㄧˊ ㄒㄧㄚˋ ㄧㄠˋ ㄎㄞ ㄏㄨㄟˋ / この後すぐ会議がある)</strong>」のように頻繁に使われます。<br>• なお、「会議」という名詞そのものは「<strong>會議 (ㄏㄨㄟˋ ㄧˋ)</strong>」ですが、「会議をする」という動詞表現としては圧倒的に「<strong>開會</strong>」が自然で広く用いられます（🇨🇳 大陸でも同様）。'
      },
      createdAt: 1791814801000 // 2026/10/12 23:20
    },
    {
      traditional: '美食街',
      zhuyin: 'ㄇㄟˇ ㄕˊ ㄐㄧㄝ',
      pinyin: 'měishíjiē',
      meaning: 'フードコート / グルメ街 (モールの飲食街)',
      example: '百貨公司樓下有很大的美食街。 (デパートの地下にとても大きなフードコートがあります)',
      column: {
        title: '🍜 台湾のデパートや地下街でおなじみの「美食街」！',
        content: '• <strong>美食 (美味しい料理)</strong>＋<strong>街 (通り・エリア)</strong>。台湾では百貨店（デパート）やショッピングモール、駅の地下にあるフードコートを「<strong>美食街 (ㄇㄟˇ ㄕˊ ㄐㄧㄝ)</strong>」と呼びます。<br>• 小籠包や牛肉麺、鉄板焼き、ドリンクスタンドなど多種多様な台湾グルメを手軽に味わえる大人気スポットです！'
      },
      createdAt: 1790872209000 // 2026/10/02 01:30
    },
    {
      traditional: '郵局',
      zhuyin: 'ㄧㄡˊ ㄐㄩˊ',
      pinyin: 'yóujú',
      meaning: '郵便局',
      example: '我想去郵局寄明信片。 (郵便局へ行って絵葉書を出したいです)',
      column: {
        title: '📮 台湾の郵便局「中華郵政（郵局）」と緑のポスト！',
        content: '• 台湾の郵便局は「<strong>郵局 (ㄧㄡˊ ㄐㄩˊ)</strong>」（正式名称: 中華郵政）。緑色の看板がトレードマークです。<br>• 街中のポストも緑色（普通郵便・航空便用）と赤色（速達・書留用）に分かれています。窓口で「<strong>寄明信片 (ㄐㄧˋ ㄇㄧㄥˊ ㄒㄧㄣˋ ㄆㄧㄢˋ / 絵葉書を出す)</strong>」や国際小包を発送できます。'
      },
      createdAt: 1790872208000 // 2026/10/02 01:30
    },
    {
      traditional: '旁邊',
      zhuyin: 'ㄆㄤˊ ㄅㄧㄢ',
      pinyin: 'pángbiān',
      meaning: '隣 / 横 / そば (側)',
      example: '郵局在便利商店的旁邊。 (郵便局はコンビニの隣にあります)',
      column: {
        title: '📍 位置関係の基本！「旁邊（となり）」と道案内',
        content: '• <strong>旁 (脇・側面)</strong>＋<strong>邊 (側・へり)</strong>＝隣、横。<br>• 「<strong>A 在 B 的旁邊</strong>（AはBの隣にあります）」の構文は道案内や場所説明の超基本です。台湾の街で「洗手間在哪裡？（トイレはどこですか？）」と聞くと「就在旁邊（すぐ隣ですよ）」と教えてくれます。'
      },
      createdAt: 1790872207000 // 2026/10/02 01:30
    },
    {
      traditional: '空位',
      zhuyin: 'ㄎㄨㄥ ㄨㄟˋ',
      pinyin: 'kōngwèi',
      meaning: '空席 / 空いている席',
      example: '請問，這裡還有空位嗎？ (すみません、ここまだ空席はありますか？)',
      column: {
        title: '🪑 カフェや夜市・食堂で必須のフレーズ「還有空位嗎？」',
        content: '• <strong>空 (空いている)</strong>＋<strong>位 (席・場所)</strong>＝空席。<br>• 混雑したカフェやフードコート、屋台で席を探すときに「<strong>請問，有空位嗎？ (ㄑㄧㄥˇ ㄨㄣˋ, ㄧㄡˇ ㄎㄨㄥ ㄨㄟˋ ㄇㄚ˙ / 空席はありますか？)</strong>」と聞くのが定番です。また「這裡有人坐嗎？（ここ誰か座っていますか？）」も同じ場面で超頻出！'
      },
      createdAt: 1790872206000 // 2026/10/02 01:30
    },
    {
      traditional: '附近',
      zhuyin: 'ㄈㄨˋ ㄐㄧㄣˋ',
      pinyin: 'fùjìn',
      meaning: '近く / 付近',
      example: '這附近有捷運站嗎？ (この近くにMRTの駅はありますか？)',
      column: {
        title: '🗺️ 旅行中に最も役立つ魔法の言葉「這附近有〜嗎？」',
        content: '• <strong>附 (沿う・付く)</strong>＋<strong>近 (近い)</strong>＝付近、近く。<br>• 「<strong>這附近有〜嗎？ (ㄓㄜˋ ㄈㄨˋ ㄐㄧㄣˋ ㄧㄡˇ...ㄇㄚ˙ / この近くに〜はありますか？)</strong>」は台湾旅行中最も多用する鉄板フレーズ！「這附近有超商嗎？（この近くにコンビニある？）」「這附近有好吃的豆花嗎？（この近くに美味しい豆花ある？）」など無限に応用できます。'
      },
      createdAt: 1790872205000 // 2026/10/02 01:30
    },
    {
      traditional: '銀行',
      zhuyin: 'ㄧㄣˊ ㄏㄤˊ',
      pinyin: 'yínháng',
      meaning: '銀行 / バンク',
      example: '我要去銀行換台幣。 (私は銀行へ台湾ドルを両替しに行きます)',
      column: {
        title: '🏦 台湾の銀行と両替「換錢（台湾ドルへの両替）」！',
        content: '• <strong>銀 (銀・金銭)</strong>＋<strong>行 (店・商業機関)</strong>＝銀行。<br>• 台湾では空港の銀行窓口や街中の「台灣銀行」「兆豐銀行」などで日本円から台湾ドル（台幣・新台幣）への両替が可能です。「<strong>換錢 (ㄏㄨㄢˋ ㄑㄧㄢˊ / お金を両替する)</strong>」と言えば通じます。'
      },
      createdAt: 1790872204000 // 2026/10/02 01:30
    },
    {
      traditional: '地方',
      zhuyin: 'ㄉㄧˋ ㄈㄤ',
      pinyin: 'dìfāng',
      meaning: '場所 / 所 / 地域',
      example: '台灣有很多好玩的地方。 (台湾には楽しい場所がたくさんあります)',
      column: {
        title: '🌏 「什麼地方？（どこ？どんな所？）」と「地方（場所）」！',
        content: '• <strong>地 (土地)</strong>＋<strong>方 (方面・地域)</strong>＝場所、所。<br>• 疑問詞「<strong>什麼地方？ (ㄕㄣˊ ㄇㄜ˙ ㄉㄧˋ ㄈㄤ)</strong>」は「どこ？ / どの場所？」という意味で「哪裡？ (ㄋㄚˇ ㄌㄧˇ)」と同様によく使われます。また「這個地方（ここ・この場所）」のように観光スポットを指すときにも大活躍します。'
      },
      createdAt: 1790872203000 // 2026/10/02 01:30
    },
    {
      traditional: '美麗的寶島',
      zhuyin: 'ㄇㄟˇ ㄌㄧˋ ˙ㄉㄜ ㄅㄠˇ ㄉㄠˇ',
      pinyin: 'měilì de bǎodǎo',
      meaning: '美しい宝の島 / フォルモサ (麗しの島・台湾の美称)',
      example: '台灣是一座美麗的寶島。 (台湾は美しい宝の島です)',
      column: {
        title: '🏝️ 「Ilha Formosa（麗しの島）」と台湾の美称「美麗的寶島」！',
        content: '• 16世紀、ポルトガル船の船員が洋上から緑豊かで美しい台湾を見て「<strong>Ilha Formosa (麗しの島)</strong>」と感嘆したことから、欧米で「<strong>Formosa（フォルモサ）</strong>」と呼ばれるようになりました。<br>• 台湾現地でも自国を誇りを持って「<strong>美麗的寶島 (ㄇㄟˇ ㄌㄧˋ ˙ㄉㄜ ㄅㄠˇ ㄉㄠˇ / 美しい宝の島)</strong>」や「<strong>美麗島</strong>」と呼び、高雄MRTの有名ステーション「美麗島站」の名前にもなっています！'
      },
      createdAt: 1790872202000 // 2026/10/02 01:30
    },
    {
      traditional: '動畫',
      zhuyin: 'ㄉㄨㄥˋ ㄏㄨㄚˋ',
      pinyin: 'dònghuà',
      meaning: 'アニメ / アニメーション',
      example: '我很喜歡看日本動畫。 (私は日本のアニメを見るのがとても好きです)',
      column: {
        title: '🎬 台湾でも大人気！「動畫（アニメ）」と「動漫（ACGカルチャー）」',
        content: '• <strong>動 (動く)</strong>＋<strong>畫 (絵・画)</strong>＝アニメーション。<br>• 台湾では日本のアニメや漫画カルチャーが絶大な人気を誇ります！アニメとマンガを合わせたオタクカルチャー全般は「<strong>動漫 (ㄉㄨㄥˋ ㄇㄢˋ)</strong>」と呼ばれ、台北の西門町や地下街にはアニメショップがずらりと並んでいます（🇨🇳 大陸でも「動畫」）。'
      },
      createdAt: 1790872201000 // 2026/10/02 01:30
    },
    {
      traditional: '車站',
      zhuyin: 'ㄔㄜ ㄓㄢˋ',
      pinyin: 'chēzhàn',
      meaning: '駅 / ステーション',
      example: '請問，車站要怎麼走？ (すみません、駅へはどう行けばいいですか？)',
      column: {
        title: '💡 「車站」と台湾の電車・MRT・バスの駅名の違い！',
        content: '• <strong>車 (車・乗り物)</strong>＋<strong>站 (停留所・駅)</strong>＝駅。乗り物全般の「駅」を表す総称です。<br>• 台湾では、台鉄（在来線）の駅を「<strong>火車站 (ㄏㄨㄛˇ ㄔㄜ ㄓㄢˋ)</strong>」、MRTの駅を「<strong>捷運站 (ㄐㄧㄝˊ ㄩㄣˋ ㄓㄢˋ)</strong>」、バス停を「<strong>公車站 (ㄍㄨㄥ ㄔㄜ ㄓㄢˋ)</strong>」と呼び分けるのが一般的です。また台北駅（台北車站）は台湾現地で親しみを込めて「<strong>北車 (ㄅㄟˇ ㄔㄜ / Běichē)</strong>」と略されます！'
      },
      createdAt: 1790872023000 // 2026/10/02 01:27
    },
    {
      traditional: '便利商店',
      zhuyin: 'ㄅㄧㄢˋ ㄌㄧˋ ㄕㄤ ㄉㄧㄢˋ',
      pinyin: 'biànlì shāngdiàn',
      meaning: 'コンビニエンスストア / コンビニ',
      example: '學校對面有一家便利商店。 (学校の向かいにコンビニが1軒あります)',
      column: {
        title: '🏪 台湾文化「便利商店」と日常の略称「超商（チャオシャン）」！',
        content: '• <strong>便利 (便利な)</strong>＋<strong>商店 (お店)</strong>＝コンビニ。<br>• 台湾では「便利商店」も看板や公式表記で使われますが、台湾ネイティブ同士の日常会話では圧倒的に略称の「<strong>超商 (ㄔㄠ ㄕㄤ / chāoshāng)</strong>」と呼ぶことが多いです（🇨🇳 大陸では「便利店」）。<br>• 台湾は世界有数のコンビニ密度を誇り、7-ELEVENや全家（ファミリーマート）は生活に欠かせないインフラです！'
      },
      createdAt: 1790872022000 // 2026/10/02 01:27
    },
    {
      traditional: '以後',
      zhuyin: 'ㄧˇ ㄏㄡˋ',
      pinyin: 'yǐhòu',
      meaning: '今後 / これから / 〜のあと (〜以降)',
      example: '我以後想在台灣生活。 (私は今後、台湾で暮らしたいです)',
      column: {
        title: '💡 「以後」と「從今以後（これからは）」！',
        content: '• 単独で文頭・副詞として「<strong>今後 / これから</strong>」を表すほか、「動詞＋以後（〜したあと）」の接続詞としても日常会話で頻出です。<br>• 強い決意を込めて「これからは・今後は絶対に」と言うときは「<strong>從今以後 (ㄘㄨㄥˊ ㄐㄧㄣ ㄧˇ ㄏㄡˋ)</strong>」という成語表現もよく使われます。'
      },
      createdAt: 1790604855000 // 2026/09/28 23:14
    },
    {
      traditional: '先',
      zhuyin: 'ㄒㄧㄢ',
      pinyin: 'xiān',
      meaning: '先に / まず / とりあえず',
      example: '你先吃，我等一下就來。 (先に食べてて、私はあとですぐ行きます)',
      column: {
        title: '🏃‍♂️ 「你先！（お先にどうぞ！）」日常の必須副詞「先」',
        content: '• 動詞の前に置いて「<strong>まず〜する / 先に〜する</strong>」を表します（例：我先走了＝お先に失礼します、先看一下菜單＝まずメニューを見よう）。<br>• エレベーターやドアで相手に順番を譲るときは、笑顔で「<strong>你先！ (ㄋㄧˇ ㄒㄧㄢ / お先にどうぞ！)</strong>」と言うのが台湾の定番マナーです。'
      },
      createdAt: 1790604854000 // 2026/09/28 23:14
    },
    {
      traditional: '參考書',
      zhuyin: 'ㄘㄢ ㄎㄠˇ ㄕㄨ',
      pinyin: 'cānkǎoshū',
      meaning: '参考書 / 学習参考書',
      example: '我買了一本華語語法參考書。 (私は台湾華語の文法参考書を1冊買いました)',
      column: {
        title: '📖 書店街・重慶南路と参考書の量詞「本 (ㄅㄣˇ)」',
        content: '• <strong>參 (比べる)</strong>＋<strong>考 (調べる)</strong>＋<strong>書 (本)</strong>＝参考書。本を数える量詞は「<strong>本 (ㄅㄣˇ)</strong>」を使います。<br>• 台北駅前の「重慶南路」はかつて100軒以上の書店がひしめいていた有名な書店街！現在でも語学学習書や受験用参考書を買い求める学生や社会人に親しまれています。'
      },
      createdAt: 1790604853000 // 2026/09/28 23:14
    },
    {
      traditional: '放在',
      zhuyin: 'ㄈㄤˋ ㄗㄞˋ',
      pinyin: 'fàngzài',
      meaning: '〜に置いてある / 〜に置く (置く＋場所)',
      example: '手機放在桌子上。 (スマホは机の上に置いてあります)',
      column: {
        title: '📦 動詞「放（置く）」＋結果補語「在（〜に）」！',
        content: '• <strong>放 (ㄈㄤˋ)</strong>（置く・入れる）＋ <strong>在 (ㄗㄞˋ)</strong>（〜に存在する）。動作の結果として物がその場所に位置すること（存現・結果補語）を表します。<br>• 台湾のコンビニ（超商）で「請放在這裡（ここに置いてください）」と言ったり、忘れ物を探す時に「你放在哪裡？（どこに置いたっけ？）」と超日常的に使われます。'
      },
      createdAt: 1790604852000 // 2026/09/28 23:14
    },
    {
      traditional: '桃園國際機場',
      zhuyin: 'ㄊㄠˊ ㄩㄢˊ ㄍㄨㄛˊ ㄐㄧˋ ㄐㄧ ㄔㄤˇ',
      pinyin: 'Táoyuán Guójì Jīchǎng',
      meaning: '桃園国際空港 (台湾最大の国際空港 / TPE)',
      example: '我們已經平安到達桃園國際機場了。 (私たちは無事に桃園国際空港に到着しました)',
      column: {
        title: '🇹🇼 台湾の空の玄関口「桃機（タオジー）」！',
        content: '• 台湾・桃園市大園区に位置する台湾最大の国際空港（空港コード: TPE）。台湾現地では略して「<strong>桃機 (ㄊㄠˊ ㄐㄧ / Táojī)</strong>」とも呼ばれます。<br>• 第1・第2ターミナルがあり、MRT桃園機場捷運（機場線）の「直達車（快速）」に乗れば台北駅まで約35分でアクセスできます。'
      },
      createdAt: 1790604851000 // 2026/09/28 23:14
    },
    {
      traditional: '比較',
      zhuyin: 'ㄅㄧˇ ㄐㄧㄠˋ',
      pinyin: 'bǐjiào',
      meaning: '割と / 比較的 / 比べる (比較する)',
      example: '我比較喜歡喝無糖烏龍茶。 (私は割と無糖烏龍茶を飲むのが好きです)',
      column: {
        title: '💡 副詞「割と・どちらかといえば」で超頻出の「比較」！',
        content: '• 動詞「比べる・比較する」だけでなく、副詞として「<strong>割と / 比較的 / どちらかといえば</strong>」という意味で台湾人の会話に常時登場します。<br>• ドリンクスタンドでの注文時も「我比較喜歡微冰（私はどちらかというと微氷が好き）」のように、自分の好みをやんわり伝えるときの鉄板表現です。'
      },
      createdAt: 1790604795000 // 2026/09/28 23:13
    },
    {
      traditional: '機場',
      zhuyin: 'ㄐㄧ ㄔㄤˇ',
      pinyin: 'jīchǎng',
      meaning: '空港 / エアポート (飛機場)',
      example: '我們坐捷運去桃園機場。 (私たちはMRTに乗って桃園空港へ行きます)',
      column: {
        title: '✈️ 台湾の玄関口！「桃園機場」と「松山機場」',
        content: '• <strong>機 (飛機＝飛行機)</strong>＋<strong>場 (場所・広場)</strong>＝空港。<br>• 台湾旅行で必ず使うのが、国際線ハブの「<strong>桃園機場 (Táoyuán Jīchǎng)</strong>」と、台北市中心部にある超便利な「<strong>松山機場 (Sōngshān Jīchǎng)</strong>」です。MRT「機場線 (Airport MRT)」で行き来できます（🇨🇳 大陸でも「機場」）。'
      },
      createdAt: 1790604794000 // 2026/09/28 23:13
    },
    {
      traditional: '接',
      zhuyin: 'ㄐㄧㄝ',
      pinyin: 'jiē',
      meaning: '迎える / 迎えに行く / (電話に) 出る / 受け取る',
      example: '我明天去機場接朋友。 (私は明日、空港へ友達を迎えに行きます)',
      column: {
        title: '🤝 「接機（空港出迎え）」と「接電話（電話に出る）」！',
        content: '• <strong>接 (ㄐㄧㄝ)</strong> は「手で受け止める・迎える」を表す万能動詞。<br>• 空港に人を迎えに行くことを「<strong>接機 (ㄐㄧㄝ ㄐㄧ)</strong>」、駅に迎えに行くことを「<strong>接人</strong>」、電話に出ることを「<strong>接電話</strong>」と言います。台湾の友達に「我開車去接你！（車で迎えに行くよ！）」と言われたら大感謝です！'
      },
      createdAt: 1790604793000 // 2026/09/28 23:13
    },
    {
      traditional: '時候',
      zhuyin: 'ㄕˊ ㄏㄡ˙',
      pinyin: 'shíhou',
      meaning: '〜のとき / ころ / 時間 (…的時候)',
      example: '我去台灣的時候，天天喝珍珠奶茶。 (台湾に行ったとき、毎日タピオカミルクティーを飲みました)',
      column: {
        title: '⏳ 「…的時候（〜のとき）」と「什麼時候（いつ？）」！',
        content: '• 「<strong>動詞/文＋的時候 (˙ㄉㄜ ㄕˊ ㄏㄡ˙)</strong>」で「〜するとき / 〜したとき」という時の接続詞を作ります。<br>• また疑問詞「<strong>什麼時候？ (ㄕㄣˊ ㄇㄜ˙ ㄕˊ ㄏㄡ˙ / いつ？)</strong>」は日常会話で超必須です（例：你什麼時候要來台灣？＝いつ台湾に来るの？）。'
      },
      createdAt: 1790604792000 // 2026/09/28 23:13
    },
    {
      traditional: '夜市',
      zhuyin: 'ㄧㄝˋ ㄕˋ',
      pinyin: 'yèshì',
      meaning: '夜市 (台湾名物のナイトマーケット)',
      example: '台灣的夜市有很多好吃的小吃。 (台湾の夜市にはたくさんの美味しい屋台グルメがあります)',
      column: {
        title: '🏮 台湾夜市文化と「逛夜市（夜市をぶらぶら歩く）」！',
        content: '• <strong>夜 (夜)</strong>＋<strong>市 (市場)</strong>。夕方から深夜まで屋台が立ち並ぶ台湾カルチャーの象徴！<br>• 夜市をぶらぶら食べ歩き・散策することを動詞「<strong>逛 (ㄍㄨㄤˋ)</strong>」を使って「<strong>逛夜市 (ㄍㄨㄤˋ ㄧㄝˋ ㄕˋ)</strong>」と言います。台北の士林・饒河街・寧夏夜市など、各都市に個性豊かな夜市があります。'
      },
      createdAt: 1790604791000 // 2026/09/28 23:13
    },
    {
      traditional: '行天宮',
      zhuyin: 'ㄒㄧㄥˊ ㄊㄧㄢ ㄍㄨㄥ',
      pinyin: 'xíngtiāngōng',
      meaning: '行天宮 (シンティエンゴン / 台北で最も参拝客が多い関羽を祀る道教寺院)',
      example: '我們明天去行天宮拜拜。 (私たちは明日、行天宮へお参りに行きます)',
      column: {
        title: '⛩️ 商売繁盛と勝負の神様「関羽」を祀る台北の名刹・行天宮！',
        content: '• 三国志の英雄・関聖帝君（関羽）を主神として祀る台北屈指のパワースポット。<br>• 商売繁盛や学業・勝負運のご利益で名高く、青い法衣を着た女性ボランティア「効労生」による無料のお祓い「<strong>收驚 (ショウジン)</strong>」に連日長蛇の列ができます。MRT中和新蘆線に「行天宮站」があります。'
      },
      createdAt: 1789144060000 // 2026/09/12 01:28
    },
    {
      traditional: '睡覺',
      zhuyin: 'ㄕㄨㄟˋ ㄐㄧㄠˋ',
      pinyin: 'shuìjiào',
      meaning: '寝る / 眠る / 睡眠をとる',
      example: '我太累了，想早點睡覺。 (とても疲れたので、早く寝たいです)',
      column: {
        title: '😴 「睡（眠る）」＋「覺（目を覚ます・感覚）」！',
        content: '• 「覺」は「感覚 (gǎnjué)」では「jué」ですが、「寝る」のときは「jiào (ㄐㄧㄠˋ)」と発音する多音字です。<br>• 離合詞（動詞＋目的語）なので、「睡個好覺（ぐっすりよく眠る）」「睡了八個小時（8時間寝た）」のように間に語句を挟むことができます。「快去睡覺！（早く寝なさい！）」は親やパートナーからの日常フレーズです。'
      },
      createdAt: 1789144059000 // 2026/09/12 01:28
    },
    {
      traditional: '打工',
      zhuyin: 'ㄉㄚˇ ㄍㄨㄥ',
      pinyin: 'dǎgōng',
      meaning: 'アルバイトをする / バイト / 働く',
      example: '他放學後去飲料店打工。 (彼は放課後、ドリンクスタンドへバイトに行きます)',
      column: {
        title: '💼 台湾の若者のアルバイト事情と「打工換宿」！',
        content: '• <strong>打</strong>（働く・従事する）＋ <strong>工</strong>（仕事・労働）。学生のアルバイトや副業を指します（パートタイマー＝工讀生）。<br>• 台湾では夏休みなどに民宿やカフェでお手伝いをして宿泊費を浮かす「<strong>打工換宿</strong>（ワーキングステイ）」が学生やバックパッカーの間で大流行しています。'
      },
      createdAt: 1789144058000 // 2026/09/12 01:28
    },
    {
      traditional: '高爾夫球',
      zhuyin: 'ㄍㄠ ㄦˇ ㄈㄨ ㄑㄧㄡˊ',
      pinyin: "gāo'ěrfūqiú",
      meaning: 'ゴルフ (球技)',
      example: '爸爸週末喜歡打高爾夫球。 (父は週末にゴルフをするのが好きです)',
      column: {
        title: '⛳ 英語の「Golf」の音訳＋球技の「球」！',
        content: '• 英語の Golf を音訳した「<strong>高爾夫 (ㄍㄠ ㄦˇ ㄈㄨ)</strong>」に球技を表す「球 (ㄑㄧㄡˊ)」を付けた名称です。<br>• 球技をする動詞は「<strong>打 (ㄉㄚˇ)</strong>」を使います（打高爾夫球＝ゴルフをする、打網球＝テニスをする、打籃球＝バスケをする）。台湾は温暖な気候で、淡水や林口などに美しいゴルフ場が点在しています。'
      },
      createdAt: 1789144057000 // 2026/09/12 01:28
    },
    {
      traditional: '週末',
      zhuyin: 'ㄓㄡ ㄇㄛˋ',
      pinyin: 'zhōumò',
      meaning: '週末 / ウィークエンド',
      example: '祝你有個愉快的週末！ (楽しい週末をお過ごしください！)',
      column: {
        title: '📅 「週（1週間）」＋「末（終わり）」！定番の週末挨拶',
        content: '• <strong>週 (ㄓㄡ)</strong>（1週間）の <strong>末 (ㄇㄛˋ)</strong>（終わり＝土曜日・日曜日）。<br>• 金曜日の夕方やメッセージの結びで「<strong>週末愉快！ (ㄓㄡ ㄇㄛˋ ㄩˊ ㄎㄨㄞˋ / 良い週末を！)</strong>」と送り合うのが台湾のビジネスや友人同士の定番マナーです。'
      },
      createdAt: 1789144056000 // 2026/09/12 01:28
    },
    {
      traditional: '計畫',
      zhuyin: 'ㄐㄧˋ ㄏㄨㄚˋ',
      pinyin: 'jìhuà',
      meaning: '予定 / 計画 / プラン / スケジュール (〜する予定である)',
      example: '你週末有什麼計畫？ (週末に何か予定はありますか？)',
      column: {
        title: '📝 台湾の公文書・標準表記「計畫」と日常の「打算」！',
        content: '• 台湾では政府公認の標準字体として「<strong>計畫</strong>」と「畫」を使うのが伝統的・公的によく用いられます（「計劃」も同義で併用されます）。名詞「予定・計画」としても動詞「計画する」としても使えます。<br>• 日常会話で「〜するつもり・予定」と言うときは「<strong>打算 (ㄉㄚˇ ㄙㄨㄢˋ / dǎsuàn)</strong>」も非常によく使われます（例：你週末打算做什麼？）。'
      },
      createdAt: 1789144055000 // 2026/09/12 01:28
    },
    {
      traditional: '德文',
      zhuyin: 'ㄉㄜˊ ㄨㄣˊ',
      pinyin: 'déwén',
      meaning: 'ドイツ語',
      example: '我想學德文和法文。 (私はドイツ語とフランス語を勉強したいです)',
      column: {
        title: '💡 台湾華語における言語名の表し方（〜文 vs 〜語）',
        content: '• <strong>德文 (ㄉㄜˊ ㄨㄣˊ)</strong>: 「德國 (Déguó / ドイツ)」の「德」＋「文 (言語・文字)」。<br>• 台湾では外国語を呼ぶ際、「英文 (英語)」「日文 (日本語)」「法文 (フランス語)」「德文 (ドイツ語)」のように「〜文」と言うのが一般的です（「德語」も通じますが、日常会話では「德文」が非常によく使われます）。'
      },
      createdAt: 1789143958000 // 2026/09/12 01:26
    },
    {
      traditional: '雜誌',
      zhuyin: 'ㄗㄚˊ ㄓˋ',
      pinyin: 'zázhì',
      meaning: '雑誌 / マガジン',
      example: '我想買這本時尚雜誌。 (このファッション雑誌を買いたいです)',
      column: {
        title: '📚 台湾の書店文化と雑誌の量詞「本 (ㄅㄣˇ)」',
        content: '• <strong>雜 (ㄗㄚˊ)</strong>（様々・多彩な）＋ <strong>誌 (ㄓˋ)</strong>（記録・記したもの）。多彩な記事を集めた出版物のこと。<br>• 雑誌や本を数えるときは量詞<strong>「本 (ㄅㄣˇ)」</strong>を使います（一本雜誌＝1冊の雑誌）。台湾には誠品書店（Eslite）をはじめ、深夜まで開いているお洒落な大型書店が多く、雑誌コーナーで立ち読み（看書）を楽しむ文化が根付いています。'
      },
      createdAt: 1789143957000 // 2026/09/12 01:26
    },
    {
      traditional: '桌子',
      zhuyin: 'ㄓㄨㄛ ㄗ˙',
      pinyin: 'zhuōzi',
      meaning: '机 / テーブル / デスク',
      example: '桌子上有杯熱咖啡。 (机の上に温かいコーヒーが一杯あります)',
      column: {
        title: '💡 「桌子」と机を数える量詞「張 (ㄓㄤ)」',
        content: '• <strong>桌 (ㄓㄨㄛ)</strong> は平らな板を支えた台・机のことで、軽声の接尾辞「子 (ㄗ˙)」が付きます。<br>• 机やテーブル、紙など「平らな面を持つもの」を数える量詞は<strong>「張 (ㄓㄤ)」</strong>を使います（一張桌子＝1台の机）。台湾の食堂では「這張桌子有人嗎？（このテーブルは空いてますか？）」と店員さんによく尋ねます。'
      },
      createdAt: 1789143956000 // 2026/09/12 01:26
    },
    {
      traditional: '木頭',
      zhuyin: 'ㄇㄨˋ ㄊㄡ˙',
      pinyin: 'mùtou',
      meaning: '木材 / 木 / 丸太 (比喩: 鈍感な人・融通が利かない人)',
      example: '這張椅子是用木頭做的。 (この椅子は木で作られています)',
      column: {
        title: '🪵 素材としての木材と、台湾の日常スラング「木頭」',
        content: '• <strong>木 (ㄇㄨˋ)</strong>＋接尾辞 <strong>頭 (ㄊㄡ˙)</strong> で「木材・角材・丸太」を表します。<br>• 台湾の日常会話やドラマでは、人の気持ちに鈍感な人や融通が利かない人のことを「<strong>木頭 (mùtou)</strong>」や「木頭人（動かない木の人＝だるまさんが転んだの鬼/鈍感な人）」とユーモアを込めて呼ぶことがあります（例：他真是個大木頭！＝彼ったら本当に鈍感なんだから！）。'
      },
      createdAt: 1789143955000 // 2026/09/12 01:26
    },
    {
      traditional: '釋迦',
      zhuyin: 'ㄕˋ ㄐㄧㄚ',
      pinyin: 'shìjiā',
      meaning: '釈迦頭 (シャカトウ / バンレイシ。台湾名物の甘い高級フルーツ)',
      example: '台東的釋迦非常甜非常好吃。 (台東の釈迦頭はとても甘くて美味しいです)',
      column: {
        title: '🍈 台湾特産フルーツの王様「釋迦（シャカ頭）」！',
        content: '• 表面のゴツゴツした凹凸がお釈迦様の螺髪（らほつ・頭の巻き毛）に似ていることから「<strong>釋迦</strong>（または釋迦頭）」と名付けられました。<br>• 台湾東部の台東県が一大産地！驚くほどクリーミーで練乳のように濃厚な甘みが特徴です。近年はパイナップルと掛け合わせた「<strong>鳳梨釋迦 (アテモヤ)</strong>」も台湾土産や贈答用として絶大な人気を誇ります。'
      },
      createdAt: 1789143954000 // 2026/09/12 01:26
    },
    {
      traditional: '襪子',
      zhuyin: 'ㄨㄚˋ ㄗ˙',
      pinyin: 'wàzi',
      meaning: '靴下 / ソックス',
      example: '他買了一雙新襪子。 (彼は新しい靴下を1足買いました)',
      column: {
        title: '🧦 靴下を数える量詞「雙 (ㄕㄨㄤ)」と「隻 (ㄓ)」',
        content: '• 2つ揃った1組（1足）の靴下は量詞<strong>「雙 (ㄕㄨㄤ)」</strong>を使い「一雙襪子」と言います。<br>• 片方だけを数える時は動物や対の片方に使う量詞<strong>「隻 (ㄓ)」</strong>を使って「一隻襪子（片方の靴下）」と呼びます（例：我少了一隻襪子！＝靴下が片方見つからない！）。'
      },
      createdAt: 1789143953000 // 2026/09/12 01:26
    },
    {
      traditional: '件',
      zhuyin: 'ㄐㄧㄢˋ',
      pinyin: 'jiàn',
      meaning: '〜着 (服を数える量詞) / 〜件 (用事・出来事を数える量詞)',
      example: '這件衣服很好看。 (この服はとても似合っています/素敵です)',
      column: {
        title: '👔 洋服や用事を数える万能量詞「件 (ㄐㄧㄢˋ)」！',
        content: '• 上着・シャツ・コート・ワンピースなど、上半身または全身の服を数える定番量詞です（一件衣服＝服1着、一件外套＝上着1着）。※ズボンやスカートなど下半身は「一條 (ㄧˋ ㄊㄧㄠˊ)」を使います。<br>• 服だけでなく「事柄・用事」にも使われ、「一件事（1つの出来事・用件）」のように日常会話で超頻出です。'
      },
      createdAt: 1789143952000 // 2026/09/12 01:26
    },
    {
      traditional: '上',
      zhuyin: 'ㄕㄤˋ',
      pinyin: 'shàng',
      meaning: '入学する / 学校に通う / 登校する (上學 / 上大學)',
      example: '他今年要上大學了。 (彼は今年、大学に入学します/大学に進学します)',
      column: {
        title: '🎒 動詞「上」の多彩な意味（学校に通う・登校する・乗る）',
        content: '• <strong>上 (ㄕㄤˋ)</strong> は動詞として後ろに場所や目的を伴い「〜へ行く・通う」を表します。<br>• <strong>上學 (ㄕㄤˋ ㄒㄩㄝˊ)</strong>（学校へ通う・登校する）、<strong>上大學 (ㄕㄤˋ ㄉㄚˋ ㄒㄩㄝˊ)</strong>（大学に進学・入学する）、<strong>上班 (ㄕㄤˋ ㄅㄢ)</strong>（出勤する・仕事に行く）、<strong>上車 (ㄕㄤˋ ㄔㄜ)</strong>（車や電車に乗る）など、台湾の日常生活で最も使われる基本動詞の1つです。'
      },
      createdAt: 1789143951000 // 2026/09/12 01:26
    },
    {
      traditional: '看過',
      zhuyin: 'ㄎㄢˋ ㄍㄨㄛ˙',
      pinyin: 'kànguò',
      meaning: '見たことがある (経験態「過」)',
      example: '我看過這部台灣電影。 (私はこの台湾映画を見たことがあります)',
      column: {
        title: '💡 動詞＋「過」で「〜したことがある（過去の経験）」！',
        content: '• <strong>看 (ㄎㄢˋ)</strong>（見る）＋ <strong>過 (ㄍㄨㄛ˙)</strong>（〜したことがある）。<br>• 動詞の直後に「過」を添えるだけで「過去にその動作を行った経験がある」を表せます（去過＝行ったことがある、吃過＝食べたことがある）。否定形は「沒看過（見たことがない）」です。'
      },
      createdAt: 1788967650000 // 2026/09/10 00:27
    },
    {
      traditional: '數學考試',
      zhuyin: 'ㄕㄨˋ ㄒㄩㄝˊ ㄎㄠˇ ㄕˋ',
      pinyin: 'shùxué kǎoshì',
      meaning: '数学テスト / 数学の試験 (考數學)',
      example: '明天學校有數學考試。 (明日、学校で数学のテストがあります)',
      column: {
        title: '💡 「考試（テスト）」と動詞「考（テストを受ける）」！',
        content: '• <strong>數學 (ㄕㄨˋ ㄒㄩㄝˊ)</strong>＝数学、<strong>考試 (ㄎㄠˇ ㄕˋ)</strong>＝試験・テスト。<br>• 台湾の学校や日常会話では「明天要考數學！（明日数学のテストがある！）」のように「動詞の考＋科目名」の形でも頻繁に使われます。'
      },
      createdAt: 1788967640000 // 2026/09/10 00:27
    },
    {
      traditional: '已經',
      zhuyin: 'ㄧˇ ㄐㄧㄥ',
      pinyin: 'yǐjīng',
      meaning: 'もう / すでに / とっくに',
      example: '我已經吃飽了。 (私はもうお腹いっぱいです)',
      column: {
        title: '💡 完了・変化を表す「已經〜了」の超定番パターン！',
        content: '• 「すでに・もう」を表す副詞。文末の「了 (ㄌㄜ˙)」とペアで「<strong>已經〜了</strong>（もう〜した）」と使うのが日常会話の鉄板フレーズです（例：我已經到了＝もう着きました、他已經出發了＝彼はもう出発しました）。'
      },
      createdAt: 1788967630000 // 2026/09/10 00:27
    },
    {
      traditional: '起床',
      zhuyin: 'ㄑㄧˇ ㄔㄨㄤˊ',
      pinyin: 'qǐchuáng',
      meaning: '起きる / 目覚める / 起床する',
      example: '我每天早上七點起床。 (私は毎朝7時に起きます)',
      column: {
        title: '💡 「起（立つ）」＋「床（ベッド）」で起き上がる！',
        content: '• <strong>起 (ㄑㄧˇ)</strong>（起きる・立ち上がる）＋ <strong>床 (ㄔㄨㄤˊ)</strong>（ベッド・寝床）。<br>• 直訳で「ベッドから起き上がる」という意味です。台湾の朝は早く、街中の朝ごはん屋さん（早餐店）には早くから起きて蛋餅（ダンピン）や豆漿（豆乳）を買いに来る人々で賑わいます。'
      },
      createdAt: 1788967505000 // 2026/09/10 00:25
    },
    {
      traditional: '七夕',
      zhuyin: 'ㄑㄧ ㄒㄧˋ',
      pinyin: 'qīxì',
      meaning: '七夕 (しちせき / 旧暦7月7日) / チャイニーズバレンタインデー',
      example: '七夕是東方的情人節。 (七夕は東洋のバレンタインデーです)',
      column: {
        title: '🇹🇼 台湾の七夕はロマンチックな「恋人たちの日」！',
        content: '• 日本の七夕は短冊に願い事を書く行事ですが、台湾では織姫と彦星の伝説にちなんで「<strong>七夕情人節</strong>」と呼ばれ、恋人同士が食事やデートを楽しむ一大イベントです。<br>• また、縁結びの神様「月下老人（月老）」がいる霞海城隍廟や龍山寺に良縁を祈願しにお参りする人が殺到する日でもあります。'
      },
      createdAt: 1788967504000 // 2026/09/10 00:25
    },
    {
      traditional: '情人節',
      zhuyin: 'ㄑㄧㄥˊ ㄖㄣˊ ㄐㄧㄝˊ',
      pinyin: 'qíngrénjié',
      meaning: 'バレンタインデー / 恋人の日',
      example: '祝大家情人節快樂！ (みなさん、ハッピーバレンタインデー！)',
      column: {
        title: '💐 台湾にはバレンタインが年に2回ある！？',
        content: '• <strong>情人 (ㄑㄧㄥˊ ㄖㄣˊ)</strong>＝恋人・愛する人、<strong>節 (ㄐㄧㄝˊ)</strong>＝祝日・記念日。<br>• 台湾では2月14日の「西洋情人節」と旧暦7月7日の「七夕情人節」の年に2回、盛大に祝われます。日本と異なり、台湾では男性が女性に花束やプレゼントを贈り、高級レストランをご馳走するのが一般的です。'
      },
      createdAt: 1788967503000 // 2026/09/10 00:25
    },
    {
      traditional: '八寶粥',
      zhuyin: 'ㄅㄚ ㄅㄠˇ ㄓㄡ',
      pinyin: 'bābǎozhōu',
      meaning: '八宝粥 (8種の穀物・豆・果実が入った甘い健康粥スイーツ)',
      example: '泰山八寶粥是台灣非常有名のおやつ。 (「泰山八宝粥」は台湾でとても有名なおやつ/缶詰です)',
      column: {
        title: '🥣 台湾人のソウルフード＆常備缶詰スイーツ！',
        content: '• <strong>八寶</strong>（もち米、小豆、緑豆、ハトムギ、ピーナッツ、龍眼など8種の宝物のような健康食材）＋ <strong>粥</strong>（おかゆ）。ほんのり自然な甘みで、温めても冷やしても美味しい台湾伝統スイーツです。<br>• 特にスーパーやコンビニで売られている「泰山八寶粥」の缶詰（蓋に折りたたみスプーン付き！）は国民的定番で、小腹が空いたときや非常食として各家庭に常備されています。'
      },
      createdAt: 1788967502000 // 2026/09/10 00:25
    },
    {
      traditional: '雙十國慶',
      zhuyin: 'ㄕㄨㄤ ㄕˊ ㄍㄨㄛˊ ㄑㄧㄥˋ',
      pinyin: 'shuāngshí guóqìng',
      meaning: '双十国慶節 (10月10日の台湾の建国記念日 / ナショナルデー)',
      example: '十月十日是台灣的雙十國慶。 (10月10日は台湾の双十国慶節です)',
      column: {
        title: '🇹🇼 10月10日は台湾最大の祝日「雙十節」！',
        content: '• <strong>雙十 (ㄕㄨㄤ ㄕˊ)</strong>：10が2つ重なる「10月10日」のこと。<strong>國慶 (ㄍㄨㄛˊ ㄑㄧㄥˋ)</strong>：国家を祝う記念日。<br>• 1911年10月10日の武昌蜂起（辛亥革命）を記念する台湾の建国記念日です。総統府前広場での盛大な軍事パレードや各都市で開催される大迫力の国慶花火大会など、台湾中が祝賀ムードに包まれます。'
      },
      createdAt: 1788967501000 // 2026/09/10 00:25
    },
    {
      traditional: '在寫功課',
      zhuyin: 'ㄗㄞˋ ㄒㄧㄝˇ ㄍㄨㄥ ㄎㄜˋ',
      pinyin: 'zài xiě gōngkè',
      meaning: '宿題をしている (宿題をする)',
      example: '我現在在寫功課。 (私は今、宿題をしています)',
      column: {
        title: '✏️ 「在寫功課」の1文字ずつの漢字分解とニュアンス',
        content: '• <strong>在 (ㄗㄞˋ)</strong>: 動詞の前に置き「〜している最中（進行形＝-ing）」を表す。<br>• <strong>寫 (ㄒㄧㄝˇ)</strong>: 「書く・記す」。手やペンで文字を書く動作。<br>• <strong>功 (ㄍㄨㄥ)</strong>: 「功績・積み重ねる努力・腕前（功夫）」。<br>• <strong>課 (ㄎㄜˋ)</strong>: 「授業・課業・課題（上課・下課の課）」。<br>➔ <strong>「功課 (gōngkè)」</strong>は「授業のために努力を積み重ねるもの＝宿題・課題」という意味になります！台湾では学校の宿題だけでなく、旅行の下調べや仕事のリサーチ・事前勉強も「做功課（下調べをする）」と表現します（🇨🇳 大陸では宿題は「作業 zuòyè」）。'
      },
      createdAt: 1788877500000 // 2026/09/08 23:25
    },
    {
      traditional: '讀書',
      zhuyin: 'ㄉㄨˊ ㄕㄨ',
      pinyin: 'dúshū',
      meaning: '勉強する / 留学する / 本を読む',
      example: '他在國外讀書。 (彼は海外で勉強しています/留学しています)',
      column: {
        title: '💡 「讀書」は「留学・進学」の意味でも大活躍！',
        content: '「本を読む」だけでなく、「学校に通う・勉強する」という意味です。台湾では「去國外讀書（海外に勉強しに行く＝留学する）」と日常的によく表現します。「留學 (ㄌㄧㄡˊ ㄒㄩㄝˊ)」や「念書 (ㄋㄧㄢˋ ㄕㄨ)」も同義です。'
      },
      createdAt: 1788877200000 // 2026/09/08 23:20
    },
    {
      traditional: '歐洲',
      zhuyin: 'ㄡ ㄓㄡ',
      pinyin: 'ōuzhōu',
      meaning: 'ヨーロッパ (欧州)',
      example: '我想去歐洲旅行。 (私はヨーロッパへ旅行に行きたいです)',
      column: {
        title: '💡 台湾華語の世界の大陸・地域名の呼び方',
        content: '「洲 (ㄓㄡ)」は大州のこと。亞洲 (アジア)、美洲 (アメリカ大陸)、歐洲 (ヨーロッパ)、澳洲 (オーストラリア)。「歐 (ㄡ)」は第1声で平らに高く発音します。'
      },
      createdAt: 1788876900000 // 2026/09/08 23:15
    },
    {
      traditional: '一雙筷子',
      zhuyin: 'ㄧˋ ㄕㄨㄤ ㄎㄨㄞˋ ㄗ˙',
      pinyin: 'yì shuāng kuàizi',
      meaning: 'お箸一膳 (おはし)',
      example: '請給我一雙筷子。 (お箸を一膳ください)',
      column: {
        title: '🥢 ペア・対のものは量詞「雙 (ㄕㄨㄤ)」を使う！',
        content: 'お箸、靴、手袋など2本・2個で1組のものは量詞「雙 (shuāng)」で数えます（一雙筷子＝箸一膳、一雙鞋子＝靴一足）。食堂やテイクアウト（外帶）でお箸をもらうときは「請給我一雙筷子！」と言えばバッチリ通じます。'
      },
      createdAt: 1788876600000 // 2026/09/08 23:10
    },
    {
      traditional: '教室',
      zhuyin: 'ㄐㄧㄠˋ ㄕˋ',
      pinyin: 'jiàoshì',
      meaning: '教室 / クラスルーム',
      example: '這是我們的中文教室。 (ここは私たちの中国語の教室です)',
      column: {
        title: '💡 「教」も「室」も第4声！強く下降調で発音する',
        content: '「教」は動詞「教える（教書）」では第1声（ㄐㄧㄠ / jiāo）ですが、「教室」「教師」「教育」など名詞・熟語では第4声（ㄐㄧㄠˋ / jiào）に変化します。「室 (ㄕˋ)」も第4声なので「ジャーオ！シー！」と力強く発音します。'
      },
      createdAt: 1788875548000 // 2026/09/08 22:52
    },
    {
      traditional: '上班族',
      zhuyin: 'ㄕㄤˋ ㄅㄢ ㄗㄨˊ',
      pinyin: 'shàngbānzú',
      meaning: 'サラリーマン / 会社員 / オフィスワーカー',
      example: '很多台灣上班族每天喝珍珠奶茶。 (多くの台湾の会社員は毎日タピオカミルクティーを飲みます)',
      column: {
        title: '🇹🇼 「上班（出勤）」＋「族（〜な人たち）」',
        content: '台湾では会社勤めの人を「上班族 (ㄕㄤˋ ㄅㄢ ㄗㄨˊ)」と呼びます。「族」は同じライフスタイルや属性を表す接尾辞で、「小資族（プチリッチ女子・若手社員）」や「追劇族（ドラマ一気見勢）」など台湾社会で大人気です。'
      },
      createdAt: 1788186821000 // 2026/08/31 23:33
    },
    {
      traditional: '粉紅色',
      zhuyin: 'ㄈㄣˇ ㄏㄨㄥˊ ㄙㄜˋ',
      pinyin: 'fěnhóngsè',
      meaning: 'ピンク色 / 桃色',
      example: '阿里山的櫻花是粉紅色的。 (阿里山の桜はピンク色です)',
      column: {
        title: '💡 パステル調の淡い赤＝ピンク色！',
        content: '「粉 (ㄈㄣˇ)」はおしろいや粉末、淡いパステル調を意味し、「紅 (ㄏㄨㄥˊ)」は赤。合わさって「淡い赤＝ピンク色」になります。台湾のドリンクスタンドやカフェでも「粉紅〜」のメニューをよく見かけます。'
      },
      createdAt: 1788186820000 // 2026/08/31 23:33
    },
    {
      traditional: '打擾',
      zhuyin: 'ㄉㄚˇ ㄖㄠˇ',
      pinyin: 'dǎrǎo',
      meaning: '失礼する / お邪魔する / 邪魔する',
      example: '不好意思，打擾一下！ (すみません、ちょっと失礼します/お邪魔します！)',
      column: {
        title: '💡 「打」＋「擾」のそれぞれの漢字の意味',
        content: '• <strong>打</strong>（対象に働きかける接頭語的動詞）＋ <strong>擾</strong>（手へん＋憂＝相手の平穏や静寂を乱す）。<br>• 直訳すると「相手の落ち着いた状態をかき乱す」＝「お邪魔する」。人にお願いするときや声をかけるときは「不好意思，打擾一下！」が台湾人の鉄板フレーズです。'
      },
      createdAt: 1788101521000 // 2026/08/30 23:52
    },
    {
      traditional: '鳳梨酥',
      zhuyin: 'ㄈㄥˋ ㄌㄧˊ ㄙㄨ',
      pinyin: 'fènglísū',
      meaning: 'パイナップルケーキ (台湾名物のお菓子)',
      example: '這是台灣很有名的鳳梨酥。 (これは台湾でとても有名なパイナップルケーキです)',
      column: {
        title: '🍍 漢字分解と台湾語「旺來（オンライ）」の大吉祥文化',
        content: '• <strong>鳳</strong>（鳳凰の尾羽のようなトゲトゲの葉）＋ <strong>梨</strong>（梨のようなみずみずしい果肉）＋ <strong>酥</strong>（口の中でホロホロ崩れるサクサク焼き菓子）。<br>• パイナップルの台湾語「旺來 (ông-lâi)」は「運気がぐんぐん栄えてやってくる（繁盛する）」と同じ音！そのため開店祝い・春節・手土産の定番吉祥菓子として愛されています（🇨🇳 大陸では「菠蘿酥」）。'
      },
      createdAt: 1788101520000 // 2026/08/30 23:52
    },
    {
      traditional: '同學',
      zhuyin: 'ㄊㄨㄥˊ ㄒㄩㄝˊ',
      pinyin: 'tóngxué',
      meaning: '同級生 / クラスメイト',
      example: '他是我的中文班同學。 (彼は私の中国語クラスの同級生です)',
      column: {
        title: '💡 「同じ学校・講座で学ぶ仲間」',
        content: '学校のクラスメイトだけでなく、中国語スクールやセミナーの同期も「同學 (ㄊㄨㄥˊ ㄒㄩㄝˊ)」です。「老同學（昔からの同級生）」のように親しみを込めて呼び合います。先生が生徒全員に呼びかけるときも「同學〜！」と言います。'
      },
      createdAt: 1788101519000 // 2026/08/30 23:52
    },
    {
      traditional: '慢用',
      zhuyin: 'ㄇㄢˋ ㄩㄥˋ',
      pinyin: 'mànyòng',
      meaning: 'ゆっくりする / ごゆっくりどうぞ',
      example: '請慢用！ (ごゆっくりお召し上がりください！/ ごゆっくりどうぞ！)',
      column: {
        title: '🇹🇼 「ゆっくり」の台湾使い分けコラム',
        content: '• <strong>慢用 (mànyòng)</strong>：食事やお茶を出すときに「ごゆっくり召し上がれ」。<br>• <strong>漫遊 (mànyóu)</strong>：街や観光地をのんびり散策・ぶらぶら歩く（例：台北漫遊）。<br>• <strong>慢活 (mànhuó)</strong>：のんびりスローライフを送る。'
      },
      createdAt: 1787758310000 // 2026/08/27 00:31
    },
    {
      traditional: '捷運站',
      zhuyin: 'ㄐㄧㄝˊ ㄩㄣˋ ㄓㄢˋ',
      pinyin: 'jiéyùnzhàn',
      meaning: 'MRT駅 (地下鉄・都市鉄道の駅)',
      example: '捷運站在哪裡？ (MRTの駅はどこですか？)',
      column: {
        title: '🚇 「捷運」の語源と「站」の意味',
        content: '• 英語の <strong>MRT (Mass Rapid Transit)</strong> の訳。<strong>捷</strong>（すばやい・敏捷）＋<strong>運</strong>（輸送・運行）＝「すばやく運ぶ高速都市輸送システム」。地下でも高架路線でも「捷運」と呼びます（🇨🇳 大陸では「地鐵」）。<br>• <strong>站</strong>（ㄓㄢˋ）は駅・停留所のこと（火車站＝電車の駅、高鐵站＝新幹線の駅、公車站＝バス停）。'
      },
      createdAt: 1787758309000 // 2026/08/27 00:31
    },
    {
      traditional: '最近',
      zhuyin: 'ㄗㄨㄟˋ ㄐㄧㄣˋ',
      pinyin: 'zuìjìn',
      meaning: '最近',
      example: '最近你好嗎？ (最近調子はどうですか？)',
      column: {
        title: '💡 日常会話の挨拶定番「最近好嗎？」',
        content: '「最近好嗎？ (ㄗㄨㄟˋ ㄐㄧㄣˋ ㄏㄠˇ ㄇㄚ˙)」は久しぶりに会った友人やチャットの冒頭で「最近どう？元気にしてる？」と声をかけるときの超定番フレーズです。'
      },
      createdAt: 1787758308000 // 2026/08/27 00:31
    },
    {
      traditional: '護照',
      zhuyin: 'ㄏㄨˋ ㄓㄠˋ',
      pinyin: 'hùzhào',
      meaning: 'パスポート',
      example: '我的護照在哪裡？ (私のパスポートはどこですか？)',
      column: {
        title: '💡 「護（守る）」＋「照（証明・照会）」',
        content: '旅行中に自らの身元を保護・証明する公的書類。「護照 (ㄏㄨˋ ㄓㄠˋ)」は台湾旅行中の免税手続き（退稅）やホテルチェックインなどで必ず提示します。'
      },
      createdAt: 1787758307000 // 2026/08/27 00:31
    }
  ];

  const STORAGE_KEY = 'taiwan_chinese_review_words_v24';

  const ReviewManager = {
    getWords: function() {
      try {
        let savedWords = null;
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          try { savedWords = JSON.parse(raw); } catch (e) { savedWords = null; }
        }

        // 最新キーがなければ過去のバージョンから引き継ぎ
        if (!savedWords || !Array.isArray(savedWords)) {
          const oldKeys = [
            'taiwan_chinese_review_words_v23',
            'taiwan_chinese_review_words_v22',
            'taiwan_chinese_review_words_v21',
            'taiwan_chinese_review_words_v20',
            'taiwan_chinese_review_words_v19',
            'taiwan_chinese_review_words_v18',
            'taiwan_chinese_review_words_v17',
            'taiwan_chinese_review_words_v16',
            'taiwan_chinese_review_words_v15',
            'taiwan_chinese_review_words_v14',
            'taiwan_chinese_review_words_v13',
            'taiwan_chinese_review_words_v12',
            'taiwan_chinese_review_words_v11',
            'taiwan_chinese_review_words_v10',
            'taiwan_chinese_review_words_v9',
            'taiwan_chinese_review_words_v8',
            'taiwan_chinese_review_words_v7',
            'taiwan_chinese_review_words_v6',
            'taiwan_chinese_review_words_v5',
            'taiwan_chinese_review_words_v4',
            'taiwan_chinese_review_words_v3',
            'taiwan_chinese_review_words_v2',
            'taiwan_chinese_review_words_v1'
          ];
          for (const k of oldKeys) {
            const oldRaw = localStorage.getItem(k);
            if (oldRaw) {
              try {
                const parsed = JSON.parse(oldRaw);
                if (Array.isArray(parsed) && parsed.length > 0) {
                  savedWords = parsed;
                  break;
                }
              } catch (e) {}
            }
          }
        }

        if (!savedWords || !Array.isArray(savedWords)) {
          savedWords = [...DEFAULT_REVIEW_WORDS];
          localStorage.setItem(STORAGE_KEY, JSON.stringify(savedWords));
          return savedWords;
        }

        // DEFAULT_REVIEW_WORDS にある新単語が savedWords に含まれていない場合は先頭に自動マージ！
        const existingSet = new Set(savedWords.map(w => w.traditional));
        const missingDefaults = DEFAULT_REVIEW_WORDS.filter(dw => !existingSet.has(dw.traditional));
        
        let merged = missingDefaults.length > 0 ? [...missingDefaults, ...savedWords] : savedWords;

        // 既存の単語にも DEFAULT_REVIEW_WORDS の正確なコミット追加日・最新コラム・例文データを補完反映！
        merged = merged.map(w => {
          const def = DEFAULT_REVIEW_WORDS.find(dw => dw.traditional === w.traditional);
          if (def) {
            return {
              ...def,
              ...w,
              createdAt: def.createdAt, // 正確なGit履歴上の追加日タイムスタンプを確実に適用
              mastered: Boolean(w.mastered), // 覚えた単語ステータス
              masteredAt: w.masteredAt || null,
              column: def.column,
              example: def.example,
              meaning: def.meaning,
              zhuyin: def.zhuyin,
              pinyin: def.pinyin
            };
          }
          return {
            ...w,
            mastered: Boolean(w.mastered),
            masteredAt: w.masteredAt || null
          };
        });

        // 新しい順（降順）にソート
        merged.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        return merged;
      } catch (e) {
        return DEFAULT_REVIEW_WORDS;
      }
    },

    saveWords: function(words) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(words));
      } catch (e) {}
    },

    isReviewWord: function(trad) {
      const words = this.getWords();
      return words.some(w => w.traditional === trad);
    },

    toggleWord: function(wordObj) {
      let words = this.getWords();
      const index = words.findIndex(w => w.traditional === wordObj.traditional);
      let isAdded = false;
      if (index >= 0) {
        words.splice(index, 1);
        isAdded = false;
      } else {
        wordObj.createdAt = Date.now(); // 登録日時（新しいものが上）
        wordObj.mastered = Boolean(wordObj.mastered);
        wordObj.masteredAt = wordObj.mastered ? Date.now() : null;
        words.unshift(wordObj);
        isAdded = true;
      }
      this.saveWords(words);
      return isAdded;
    },

    removeWord: function(trad) {
      let words = this.getWords();
      words = words.filter(w => w.traditional !== trad);
      this.saveWords(words);
    },

    // 覚えた（マスター済み）単語の判定
    isMastered: function(trad) {
      const words = this.getWords();
      const word = words.find(w => w.traditional === trad);
      return Boolean(word && word.mastered);
    },

    // 覚えた（マスター済み）状態のトグル
    toggleMastered: function(trad) {
      let words = this.getWords();
      const word = words.find(w => w.traditional === trad);
      if (word) {
        word.mastered = !word.mastered;
        word.masteredAt = word.mastered ? Date.now() : null;
        this.saveWords(words);
        return word.mastered;
      }
      return false;
    },

    // 覚えた状態を明示的に設定
    setMastered: function(trad, mastered) {
      let words = this.getWords();
      const word = words.find(w => w.traditional === trad);
      if (word) {
        word.mastered = Boolean(mastered);
        word.masteredAt = word.mastered ? Date.now() : null;
        this.saveWords(words);
        return word.mastered;
      }
      return false;
    },

    // 覚えた単語のみ取得
    getMasteredWords: function() {
      const words = this.getWords();
      return words.filter(w => Boolean(w.mastered));
    },

    // 未習得（復習中）単語のみ取得
    getActiveWords: function() {
      const words = this.getWords();
      return words.filter(w => !w.mastered);
    },

    // 各状態の単語数をカウント取得
    getCounts: function() {
      const words = this.getWords();
      const masteredCount = words.filter(w => Boolean(w.mastered)).length;
      return {
        total: words.length,
        mastered: masteredCount,
        active: words.length - masteredCount
      };
    },

    formatDate: function(timestamp) {
      if (!timestamp) return '';
      const d = new Date(timestamp);
      if (isNaN(d.getTime())) return '';
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}/${m}/${day}`;
    }
  };

  window.ReviewManager = ReviewManager;

  // ブックマークボタンの自動クリックバインド
  if (typeof document !== 'undefined') {
    document.addEventListener('click', function(e) {
      const btn = e.target.closest('.bookmark-btn');
      if (btn) {
        e.stopPropagation();
        const trad = btn.getAttribute('data-trad');
        const zhuyin = btn.getAttribute('data-zhuyin') || '';
        const pinyin = btn.getAttribute('data-pinyin') || '';
        const meaning = btn.getAttribute('data-meaning') || '';
        const example = btn.getAttribute('data-example') || '';

        if (trad) {
          const isAdded = ReviewManager.toggleWord({
            traditional: trad,
            zhuyin: zhuyin,
            pinyin: pinyin,
            meaning: meaning,
            example: example
          });
          btn.classList.toggle('active', isAdded);
          btn.textContent = isAdded ? '⭐' : '☆';

          // 更新イベント発行
          document.dispatchEvent(new CustomEvent('review-words-changed', {
            detail: { traditional: trad, action: isAdded ? 'added' : 'removed' }
          }));
        }
      }
    });

    // 「覚えた！」（マスター）ボタンの自動クリックバインド
    document.addEventListener('click', function(e) {
      const btn = e.target.closest('.master-btn');
      if (btn) {
        e.stopPropagation();
        const trad = btn.getAttribute('data-trad');
        if (trad && window.ReviewManager) {
          const isMastered = ReviewManager.toggleMastered(trad);
          btn.classList.toggle('active', isMastered);
          const iconEl = btn.querySelector('.master-icon');
          const textEl = btn.querySelector('.master-text');
          if (iconEl) iconEl.textContent = isMastered ? '🎉' : '✅';
          if (textEl) textEl.textContent = isMastered ? '覚えた！（復習に戻す）' : '覚えた！';

          const card = btn.closest('.review-word-card');
          if (card) {
            card.classList.toggle('is-mastered', isMastered);
          }

          // 更新イベント発行
          document.dispatchEvent(new CustomEvent('review-words-changed', {
            detail: { traditional: trad, action: 'mastered-toggle', isMastered: isMastered }
          }));
        }
      }
    });
  }

  // 画面フッターの端にバージョン表記 (v1.1.0) を自動描画
  function renderVersionBadge() {
    if (typeof document === 'undefined') return;
    const footerContainer = document.querySelector('.footer .container') || document.querySelector('.footer');
    if (footerContainer && !footerContainer.querySelector('.version-badge')) {
      const badge = document.createElement('span');
      badge.className = 'version-badge';
      badge.textContent = window.APP_VERSION;
      footerContainer.appendChild(badge);
    }
  }

  // ==================== 目次サイドバー＆ScrollSpy制御 ====================
  function initSidebarTOC() {
    if (typeof document === 'undefined') return;

    const sidebarNav = document.getElementById('sidebar-nav');
    const toggleBtn = document.getElementById('sidebar-toggle-btn');
    const closeBtn = document.getElementById('sidebar-close-btn');
    const overlay = document.getElementById('sidebar-overlay');
    const links = document.querySelectorAll('.sidebar-link[data-target]');

    // モバイル用ドロワー開閉
    const openDrawer = () => {
      if (sidebarNav) sidebarNav.classList.add('open');
      if (overlay) overlay.classList.add('active');
    };
    const closeDrawer = () => {
      if (sidebarNav) sidebarNav.classList.remove('open');
      if (overlay) overlay.classList.remove('active');
    };

    if (toggleBtn) toggleBtn.addEventListener('click', openDrawer);
    if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
    if (overlay) overlay.addEventListener('click', closeDrawer);

    // スムーススクロール＆クリック時クローズ
    links.forEach(link => {
      link.addEventListener('click', (e) => {
        const targetId = link.getAttribute('data-target');
        const targetEl = document.getElementById(targetId);
        if (targetEl) {
          e.preventDefault();
          targetEl.scrollIntoView({ behavior: 'smooth' });
          closeDrawer();
        }
      });
    });

    // ScrollSpy（スクロール位置に応じたアクティブハイライト）
    if ('IntersectionObserver' in window && links.length > 0) {
      const sections = [];
      links.forEach(link => {
        const targetId = link.getAttribute('data-target');
        const el = document.getElementById(targetId);
        if (el) sections.push(el);
      });

      const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            links.forEach(link => {
              const targetId = link.getAttribute('data-target');
              if (targetId === id) {
                link.classList.add('active');
              } else {
                link.classList.remove('active');
              }
            });
          }
        });
      }, {
        root: null,
        rootMargin: '-20% 0px -60% 0px',
        threshold: 0
      });

      sections.forEach(sec => observer.observe(sec));
    }
  }

  if (typeof document !== 'undefined') {
    const onReady = () => {
      renderVersionBadge();
      initSidebarTOC();
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onReady);
    } else {
      onReady();
    }
  }

})(window);

