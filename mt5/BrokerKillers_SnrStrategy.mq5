//+------------------------------------------------------------------+
//| BrokerKillers_SnrStrategy.mq5                                    |
//+------------------------------------------------------------------+
//
// Правила (как на сайте):
//  1. GAP SNR: две свечи одного цвета, вторая импульсная; уровень — закрытие первой, граница — тень второй.
//  2. Направление на H4 и на H1 совпадает (пробит последний встречный уровень).
//  3. Первый возврат к свежему уровню: свеча H1 касается его и закрывается обратно — вход по рынку.
//  4. Стоп за границей гэпа (+0,1 ATR), тейк-профит 5 рисков.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "GAP SNR на H1 по направлению H4 и H1: вход на первом возврате к свежему уровню, цель 1:5."

#define BK_NAME  "SnR Strategy · H1"
#define BK_MAGIC 20262017
#define BK_TAG   "BK SnR"
#define BK_NO_UNIT

#include "include/BkEA.mqh"
#include "include/core/Sf.mqh"

input group "Стратегия"
input double InpRR = 5.0;   // Тейк-профит, рисков

datetime g_bar = 0;
int      g_pRR;

bool BkStrategyInit()
  {
   g_pRR = BkParam("rr", "Тейк-профит, рисков", InpRR);
   BkNewBar(PERIOD_H1, g_bar);
   g_bkInfo = "Ждём возврат к свежему уровню";
   return true;
  }

void BkStrategyTick()
  {
   if(!BkNewBar(PERIOD_H1, g_bar) || BkPositions() > 0) return;
   BkBar h1[], h4[];
   if(BkLoad(PERIOD_H1, 500, h1) < 60 || !BkFresh(h1[ArraySize(h1) - 1].t, 3600, 120)) return;
   if(BkLoadUtc(14400, 200, h4) < 30) return;
   BkSetup s;
   SfLevel lv;
   SfDetect(h1, h4, s, lv);
   if(!s.valid) return;
   if(GlobalVariableCheck(BkKey("sigTime")) && (long)GlobalVariableGet(BkKey("sigTime")) == s.signalTime) return;
   GlobalVariableSet(BkKey("sigTime"), (double)s.signalTime);
   if(BkNewsBlocked())
     {
      g_bkStatus = "Сигнал пропущен: скоро важная новость";
      return;
     }
   double price = SymbolInfoDouble(_Symbol, s.dir > 0 ? SYMBOL_ASK : SYMBOL_BID);
   s.tp = price + s.dir * BkP(g_pRR) * MathAbs(price - s.sl);
   BkClearLevels();
   BkHLine("snr", lv.price, clrGoldenrod, "SnR уровень");
   BkHLine("lim", lv.limit, clrGray, "Граница гэпа", STYLE_DOT);
   BkOpen(s);
  }
