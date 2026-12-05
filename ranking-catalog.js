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
  },
  "hunt": {
    "title": "にゃんハント！",
    "metrics": {
      "clears": {
        "label": "累計捕獲数（全ステージ）",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "匹",
        "group": "全ステージ"
      },
      "high_score": {
        "label": "ひだまり公園 最高得点",
        "type": "max",
        "min": 1000,
        "max": 6400,
        "unit": "点",
        "group": "ひだまり公園"
      },
      "park_time": {
        "label": "ひだまり公園 最速捕獲",
        "type": "min",
        "min": 1,
        "max": 86400,
        "unit": "秒",
        "group": "ひだまり公園"
      },
      "park_moves": {
        "label": "ひだまり公園 最少手数",
        "type": "min",
        "min": 10,
        "max": 25,
        "unit": "手",
        "group": "ひだまり公園"
      },
      "cave_score": {
        "label": "きらきら洞窟 最高得点",
        "type": "max",
        "min": 1000,
        "max": 6400,
        "unit": "点",
        "group": "きらきら洞窟"
      },
      "cave_time": {
        "label": "きらきら洞窟 最速捕獲",
        "type": "min",
        "min": 1,
        "max": 86400,
        "unit": "秒",
        "group": "きらきら洞窟"
      },
      "cave_moves": {
        "label": "きらきら洞窟 最少手数",
        "type": "min",
        "min": 26,
        "max": 64,
        "unit": "手",
        "group": "きらきら洞窟"
      },
      "forest_score": {
        "label": "迷いの森 最高得点",
        "type": "max",
        "min": 1000,
        "max": 6400,
        "unit": "点",
        "group": "迷いの森"
      },
      "forest_time": {
        "label": "迷いの森 最速捕獲",
        "type": "min",
        "min": 1,
        "max": 86400,
        "unit": "秒",
        "group": "迷いの森"
      },
      "forest_moves": {
        "label": "迷いの森 最少手数",
        "type": "min",
        "min": 40,
        "max": 100,
        "unit": "手",
        "group": "迷いの森"
      },
      "town_score": {
        "label": "真夜中の街 最高得点",
        "type": "max",
        "min": 1000,
        "max": 6400,
        "unit": "点",
        "group": "真夜中の街"
      },
      "town_time": {
        "label": "真夜中の街 最速捕獲",
        "type": "min",
        "min": 1,
        "max": 86400,
        "unit": "秒",
        "group": "真夜中の街"
      },
      "town_moves": {
        "label": "真夜中の街 最少手数",
        "type": "min",
        "min": 90,
        "max": 225,
        "unit": "手",
        "group": "真夜中の街"
      },
      "demon_score": {
        "label": "魔王モード 最高得点",
        "type": "max",
        "min": 1000,
        "max": 6400,
        "unit": "点",
        "group": "魔王モード"
      },
      "demon_time": {
        "label": "魔王モード 最速討伐",
        "type": "min",
        "min": 1,
        "max": 86400,
        "unit": "秒",
        "group": "魔王モード"
      },
      "demon_moves": {
        "label": "魔王モード 最少手数",
        "type": "min",
        "min": 90,
        "max": 225,
        "unit": "手",
        "group": "魔王モード"
      },
      "demon_clears": {
        "label": "魔王モード 討伐回数",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "回",
        "group": "魔王モード"
      }
    }
  },
  "cube": {
    "title": "にゃんキューブ！",
    "metrics": {
      "time_1": {
        "label": "はじめての組み木 最速クリア",
        "type": "min",
        "min": 1,
        "max": 2592000,
        "unit": "秒",
        "group": "はじめての組み木"
      },
      "moves_1": {
        "label": "はじめての組み木 最少手数",
        "type": "min",
        "min": 1,
        "max": 100000,
        "unit": "手",
        "group": "はじめての組み木"
      },
      "time_2": {
        "label": "ねじねじ組み木 最速クリア",
        "type": "min",
        "min": 1,
        "max": 2592000,
        "unit": "秒",
        "group": "ねじねじ組み木"
      },
      "moves_2": {
        "label": "ねじねじ組み木 最少手数",
        "type": "min",
        "min": 1,
        "max": 100000,
        "unit": "手",
        "group": "ねじねじ組み木"
      },
      "time_3": {
        "label": "いろいろ組み木 最速クリア",
        "type": "min",
        "min": 1,
        "max": 2592000,
        "unit": "秒",
        "group": "いろいろ組み木"
      },
      "moves_3": {
        "label": "いろいろ組み木 最少手数",
        "type": "min",
        "min": 1,
        "max": 100000,
        "unit": "手",
        "group": "いろいろ組み木"
      },
      "time_4": {
        "label": "ひみつの組み木 最速クリア",
        "type": "min",
        "min": 1,
        "max": 2592000,
        "unit": "秒",
        "group": "ひみつの組み木"
      },
      "moves_4": {
        "label": "ひみつの組み木 最少手数",
        "type": "min",
        "min": 1,
        "max": 100000,
        "unit": "手",
        "group": "ひみつの組み木"
      },
      "time_5": {
        "label": "さいごの組み木 最速クリア",
        "type": "min",
        "min": 1,
        "max": 2592000,
        "unit": "秒",
        "group": "さいごの組み木"
      },
      "moves_5": {
        "label": "さいごの組み木 最少手数",
        "type": "min",
        "min": 1,
        "max": 100000,
        "unit": "手",
        "group": "さいごの組み木"
      },
      "practice_clears": {
        "label": "実践モード累計クリア",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "回",
        "group": "実践モード・総合"
      },
      "practice_level": {
        "label": "最高クリアLv",
        "type": "max",
        "min": 1,
        "max": 10,
        "unit": "Lv",
        "group": "実践モード・総合"
      },
      "practice_clears_1": {
        "label": "Lv.1 クリア回数",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "回",
        "group": "実践モード・レベル別"
      },
      "practice_clears_2": {
        "label": "Lv.2 クリア回数",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "回",
        "group": "実践モード・レベル別"
      },
      "practice_clears_3": {
        "label": "Lv.3 クリア回数",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "回",
        "group": "実践モード・レベル別"
      },
      "practice_clears_4": {
        "label": "Lv.4 クリア回数",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "回",
        "group": "実践モード・レベル別"
      },
      "practice_clears_5": {
        "label": "Lv.5 クリア回数",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "回",
        "group": "実践モード・レベル別"
      },
      "practice_clears_6": {
        "label": "Lv.6 クリア回数",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "回",
        "group": "実践モード・レベル別"
      },
      "practice_clears_7": {
        "label": "Lv.7 クリア回数",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "回",
        "group": "実践モード・レベル別"
      },
      "practice_clears_8": {
        "label": "Lv.8 クリア回数",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "回",
        "group": "実践モード・レベル別"
      },
      "practice_clears_9": {
        "label": "Lv.9 クリア回数",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "回",
        "group": "実践モード・レベル別"
      },
      "practice_clears_10": {
        "label": "Lv.10 クリア回数",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "回",
        "group": "実践モード・レベル別"
      },
      "maou_clears": {
        "label": "魔王モード 完全クリア回数",
        "type": "sum",
        "min": 1,
        "max": 1,
        "unit": "回",
        "group": "魔王モード"
      },
      "maou_floor": {
        "label": "魔王モード 最高到達階層",
        "type": "max",
        "min": 1,
        "max": 5,
        "unit": "階",
        "group": "魔王モード"
      },
      "maou_progress": {
        "label": "魔王モード 最大解体率",
        "type": "max",
        "min": 0,
        "max": 100,
        "unit": "%",
        "group": "魔王モード"
      }
    }
  },
  "dungeon": {
    "title": "にゃんジョン！！",
    "metrics": {
      "reach": {
        "label": "最高到達難易度・階層",
        "type": "max",
        "min": 101,
        "max": 430,
        "unit": "",
        "ranges": [
          [
            101,
            103
          ],
          [
            201,
            205
          ],
          [
            301,
            310
          ],
          [
            401,
            430
          ]
        ],
        "format": "dungeon-reach"
      }
    }
  }
};
