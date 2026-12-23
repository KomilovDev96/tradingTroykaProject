//+------------------------------------------------------------------+
//| BrokerKillers_BiasSnr.mq5                                        |
//+------------------------------------------------------------------+
//
// Правила (как на сайте): уровень, снятие ликвидности, ордер-блок, стоп и цель — как в «SNR-Квазимодо»,
// а направление берётся из дневного Bias (вчерашний уровень снят, тень не слишком глубокая).
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Bias-SNR: направление от дневного Bias, вход по правилам SNR-Квазимодо на M15."

#define BK_NAME  "Bias-SNR · M15"
#define BK_MAGIC 20262009
#define BK_TAG   "BK BiasSNR"

#include "include/BkEA.mqh"
#include "include/core/Snr.mqh"
#include "include/core/Kb.mqh"

#define SNR_BIAS_MODE true

input group "Стратегия"
input int    InpTouchLimit = 2;     // Сколько касаний уровень уже мог получить
input double InpMinRR      = 1.5;   // Мин. прибыль/риск

datetime g_bar = 0;
int      g_pTouch, g_pRR;
double   g_lastLevelTime = 0, g_lastTime = 0;
int      g_lastDir = 0;

bool BkStrategyInit()
  {
   g_pTouch = BkParam("touch", "Касаний уровня не более", InpTouchLimit);
   g_pRR    = BkParam("rr", "Мин. прибыль/риск", InpMinRR);
   BkNewBar(PERIOD_M15, g_bar);
   g_bkInfo = "Анализ на закрытии свечей M15";
   return true;
  }

//--- направление: тренд D1 и H4 вместе (SNR) или дневной Bias (Bias-SNR); 0 = нет сделки
int Direction(const BkBar &m15[], const BkBar &h1[])
  {
   BkBar d1[];
   if(SNR_BIAS_MODE)
     {
      if(BkLoadUtc(86400, 30, d1) < 2) return 0;
      KbConfig cfg;
      KbDefault(cfg);
      BkBar live[];
      if(BkLoad(PERIOD_M15, 200, live, true) < 20) return 0;
      KbBias bias = KbFind(d1, live, h1, SymbolInfoDouble(_Symbol, SYMBOL_BID), BkNowUtc(), cfg);
      return bias.ok && bias.shadowOk ? bias.dir : 0;
     }
   BkBar h4[];
   if(BkLoadUtc(86400, 60, d1) < 10 || BkLoadUtc(14400, 100, h4) < 10) return 0;
   int daily = SnrTrend(d1), four = SnrTrend(h4);
   return daily == four ? daily : 0;
  }

void BkStrategyTick()
  {
   if(!BkNewBar(PERIOD_M15, g_bar)) return;
   BkBar m15[], h1[];
   if(BkLoad(PERIOD_M15, 200, m15) < 30 || BkLoad(PERIOD_H1, 150, h1) < 12) return;
   int dir = Direction(m15, h1);
   BkClearLevels();
   if(dir == 0)
     {
      g_bkInfo = SNR_BIAS_MODE ? "Дневной Bias не даёт направления" : "Тренды D1 и H4 не совпадают";
      return;
     }
   SnrConfig cfg;
   SnrDefault(cfg);
   cfg.touchLimit = (int)BkP(g_pTouch);
   cfg.minRr = BkP(g_pRR);
   double price = SymbolInfoDouble(_Symbol, dir > 0 ? SYMBOL_ASK : SYMBOL_BID);
   BkSetup s;
   SnrResult r = SnrEvaluate(dir, m15, h1, price, cfg, s);
   if(r.stage > 0) BkHLine("level", r.level, clrDodgerBlue, "Свежий уровень");
   g_bkInfo = StringFormat("Направление %s · проверок пройдено %d из 5", dir > 0 ? "BUY" : "SELL", r.stage);
   if(!s.valid || BkPositions() > 0 || !BkFresh(m15[ArraySize(m15) - 1].t, 900, 120)) return;
   double now = (double)BkNowUtc();
   if(s.dir == g_lastDir && (double)r.levelTime == g_lastLevelTime && now - g_lastTime < 7200) return;
   if(BkOpen(s))
     {
      g_lastDir = s.dir;
      g_lastLevelTime = (double)r.levelTime;
      g_lastTime = now;
     }
  }
