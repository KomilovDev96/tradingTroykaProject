//+------------------------------------------------------------------+
//| BrokerKillers_TroikaH1.mq5                                       |
//+------------------------------------------------------------------+
//
// Правила (как на сайте):
//  1. Три закрытые часовые свечи подряд одного цвета (только первая тройка серии).
//  2. Вход на открытии четвёртой свечи. Стоп: минимум (максимум) тройки с буфером 1 пункт.
//  3. Дневной ход = среднее (High − Low) 8 последних дней. Шаг = ход / 3. Тейк-профит = 3 дневных хода.
//  4. Цена прошла шаг 1 — стоп на вход; шаг 2 — стоп на цену шага 1.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Долгосрочная (H1): три часовые свечи в одну сторону, вход на открытии четвёртой, цели по среднему дневному ходу."

#define BK_NAME  "Долгосрочная Тройка · H1"
#define BK_MAGIC 20261220
#define BK_TAG   "BK TroikaH1"
#define BK_DEF_MAXPOS 10     // новый сигнал открывается, не дожидаясь закрытия прошлой сделки
#define BK_DEF_NEWS_BEFORE 0
#define BK_DEF_NEWS_AFTER  0

#include "include/BkEA.mqh"
#include "include/core/Troika.mqh"

input group "Стратегия"
input int    InpAdrDays   = 8;       // Дней для среднего дневного хода
input double InpSlBuffer  = 1.0;     // Буфер стопа за тройкой, пунктов (1 пункт золота = $1)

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
