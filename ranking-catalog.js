// Shared ranking catalog. Add game/metric here and update Firebase rules together.
export const catalog = {
  "pazu": {
    "title": "にゃんぱず！",
    "metrics": {
      "endless_score": {
        "label": "エンドレス最高得点",
        "type": "max",
        "unit": "点",
        "max": 1000000000
      },
      "timed_score": {
        "label": "タイムアタック最高得点",
        "type": "max",
        "unit": "点",
        "max": 1000000000
      },
      "cpu_wins": {
        "label": "CPU対戦勝利数",
        "type": "sum",
        "unit": "勝",
        "max": 1
      },
      "online_wins": {
        "label": "オンライン対戦勝利数",
        "type": "sum",
        "unit": "勝",
        "max": 1
      }
    }
  },
  "jara": {
    "title": "にゃんじゃら！",
    "metrics": {
      "wins": {
        "label": "累計勝利数",
        "type": "sum",
        "unit": "勝",
        "max": 1
      },
      "high_score": {
        "label": "最高得点",
        "type": "max",
        "unit": "点",
        "max": 1000000000,
        "min": -1000000000
      },
      "matches": {
        "label": "累計対局数",
        "type": "sum",
        "unit": "局",
        "max": 1
      }
    }
  },
  "cross": {
    "title": "にゃんクロス",
    "metrics": {
      "clears": {
        "label": "累計クリア数",
        "type": "sum",
        "unit": "問",
        "max": 1
      },
      "level": {
        "label": "最高クリアレベル",
        "type": "max",
        "unit": "Lv.",
        "max": 10,
        "min": 1
      },
      "time_5": {
        "label": "5×5 最速クリア",
        "type": "min",
        "unit": "秒",
        "max": 86400,
        "min": 1
      },
      "time_10": {
        "label": "10×10 最速クリア",
        "type": "min",
        "unit": "秒",
        "max": 86400,
        "min": 1
      },
      "time_15": {
        "label": "15×15 最速クリア",
        "type": "min",
        "unit": "秒",
        "max": 86400,
        "min": 1
      }
    }
  }
};
