//+------------------------------------------------------------------+
//| BrokerKillers_Troyka.mq5                                         |
//+------------------------------------------------------------------+
//
// Правила (как на сайте):
//  1. Три закрытые 5-минутные свечи подряд одного цвета — вход сразу после закрытия третьей.
//  2. Стоп — цена открытия первой свечи тройки. Тейк-профита нет.
//  3. Прибыль +4 пункта → стоп +2; дальше каждые +2 пункта стоп поднимается ещё на 2.
//  4. Каждая новая тройка открывает новую позицию (не больше «Позиций одновременно»).
// График: любой, таймфрейм M5 удобнее для наблюдения. Символ: XAUUSD (GOLD).
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Скальпинг «Тройка»: три свечи M5 в одну сторону, стоп на открытии первой, стоп подтягивается шагами."

#define BK_NAME  "Тройка · M5"
#define BK_MAGIC 20262001
#define BK_TAG   "BK Troyka"
#define BK_DEF_NEWS_BEFORE 0
#define BK_DEF_NEWS_AFTER  0

#define BK_DEF_MAXPOS 10
#include "include/BkEA.mqh"
#include "include/core/Troika.mqh"

input group "Стратегия"
input double InpTrailTrigger = 4.0;   // Прибыль для первого подтягивания стопа, пунктов
input double InpTrailStep    = 2.0;   // Шаг подтягивания, пунктов

BkStreak g_streak;
datetime g_bar = 0;
int      g_pTrigger, g_pStep;

bool BkStrategyInit()
  {
   g_pTrigger = BkParam("trigger", "Трейлинг: старт, пунктов", InpTrailTrigger);
   g_pStep    = BkParam("step", "Трейлинг: шаг, пунктов", InpTrailStep);
   g_streak.count = 0;
   g_streak.dir = 0;
   BkNewBar(PERIOD_M5, g_bar);
   BkProgress(0, 3, 0, "Готовность: 0 из 3 свечей");
   return true;
  }

void BkStrategyTick()
  {
   if(!BkNewBar(PERIOD_M5, g_bar)) return;
   BkBar m5[];
   if(BkLoad(PERIOD_M5, 1, m5) < 1 || !BkFresh(m5[0].t, 300, 120)) return;
   BkSetup s;
   BkTroikaCandle(g_streak, m5[0], 0.0, g_bkUnit, s);
   string side = g_streak.dir > 0 ? "BUY" : "SELL";
   BkProgress(g_streak.count, 3, g_streak.dir, g_streak.count > 0 ? StringFormat("Готовность %s: %d из 3 свечей", side, g_streak.count) : "Готовность: 0 из 3 свечей");
   if(!s.valid) return;
   double trigger = BkP(g_pTrigger), step = BkP(g_pStep);
   s.a = trigger * g_bkUnit;
   s.b = step * g_bkUnit;
   s.c = MathMax(0.0, trigger - step) * g_bkUnit;
   BkOpen(s);
  }
