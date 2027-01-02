//+------------------------------------------------------------------+
//| BrokerKillers_HourlyTroika.mq5                                   |
//+------------------------------------------------------------------+
//
// Правила: как «Долгосрочная H1», но буфер стопа 0.2 пункта (2 пипса).
// Входит на каждую новую тройку, не дожидаясь закрытия прошлой сделки
// (InpMaxPositions, по умолчанию 10). На сайте сделка одна одновременно.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Часовая тройка: три свечи H1 в одну сторону, вход на каждую новую тройку, стоп с буфером 2 пипса."

#define BK_NAME  "Часовая Тройка · H1"
#define BK_MAGIC 20262014
#define BK_TAG   "BK HourTroika"
#define BK_DEF_MAXPOS 10     // новый сигнал открывается, не дожидаясь закрытия прошлой сделки
#define BK_DEF_NEWS_BEFORE 0
#define BK_DEF_NEWS_AFTER  0

#include "include/BkEA.mqh"
#include "include/core/Troika.mqh"

input group "Стратегия"
input int    InpAdrDays   = 8;       // Дней для среднего дневного хода
input double InpSlBuffer  = 0.2;     // Буфер стопа за тройкой, пунктов (1 пункт золота = $1)

datetime g_bar = 0;
int      g_pDays, g_pBuffer;

bool BkStrategyInit()
  {
   g_pDays   = BkParam("days", "Дней для дневного хода", InpAdrDays);
   g_pBuffer = BkParam("buffer", "Буфер стопа, пунктов", InpSlBuffer);
   BkNewBar(PERIOD_H1, g_bar);
   return true;
  }

//--- полоска готовности: как «свечей N из 3» на сайте
void ShowProgress()
  {
   BkBar h[];
   int run = BkLoad(PERIOD_H1, 24, h) > 0 ? BkRun(h) : 0;
   int count = (int)MathAbs(run);
   string side = run > 0 ? "BUY" : "SELL";
   if(count == 0) BkProgress(0, 3, 0, "Готовность: 0 из 3 свечей");
   else if(count > 3) BkProgress(3, 3, run, StringFormat("%s: серия из %d свечей уже отработана", side, count));
   else BkProgress(count, 3, run, StringFormat("Готовность %s: %d из 3 свечей", side, count));
  }

void BkStrategyTick()
  {
   ShowProgress();
   double speed = BkDailySpeed((int)BkP(g_pDays));
   g_bkInfo = StringFormat("Дневной ход %.2f · шаг %.2f", speed, speed / 3.0);
   if(!BkNewBar(PERIOD_H1, g_bar)) return;
   BkBar h[];
   if(BkLoad(PERIOD_H1, 4, h) < 4 || !BkFresh(h[3].t, 3600, 300)) return;
   double price = SymbolInfoDouble(_Symbol, BkColour(h[3]) > 0 ? SYMBOL_ASK : SYMBOL_BID);
   BkSetup s;
   BkTroikaH1(h, price, speed, BkP(g_pBuffer) * g_bkUnit, s);
   if(s.valid) BkOpen(s);
  }
