//+------------------------------------------------------------------+
//| «Тройка»: скальпинг M5 (engine.ts) и часовая (longTerm.ts)        |
//+------------------------------------------------------------------+
#ifndef BK_CORE_TROIKA
#define BK_CORE_TROIKA

#include "Common.mqh"

#define TR_TRAIL_TRIGGER 4.0
#define TR_TRAIL_STEP    2.0

//--- идущая серия свечей одного цвета (скальпинг)
struct BkStreak
  {
   int    dir;
   int    count;
   double startOpen;
   long   startTime;
  };

//--- очередная закрытая свеча M5; сигнал, когда набралось три. price — цена входа
void BkTroikaCandle(BkStreak &st, const BkBar &bar, const double price, const double unit, BkSetup &out)
  {
   BkNoSetup(out);
   int dir = BkColour(bar);
   if(dir == 0)
     {
      st.count = 0;
      st.dir = 0;
      return;
     }
   if(st.count == 0 || st.dir != dir)
     {
      st.dir = dir;
      st.count = 1;
      st.startOpen = bar.o;
      st.startTime = bar.t;
      return;
     }
   st.count = st.count + 1;
   if(st.count < 3) return;
   out.valid = true;
   out.dir = dir;
   out.sl = st.startOpen;                       // открытие первой свечи тройки
   out.tp = 0.0;
   out.mode = 1;                                // +4 → стоп +2, дальше каждые +2 ещё на 2
   out.a = TR_TRAIL_TRIGGER * unit;
   out.b = TR_TRAIL_STEP * unit;
   out.c = (TR_TRAIL_TRIGGER - TR_TRAIL_STEP) * unit;
   out.signalTime = st.startTime;
   st.count = 0;
   st.dir = 0;
  }

//--- сколько последних закрытых свечей одного цвета; знак — направление, 0 — последняя свеча доджи
int BkRun(const BkBar &h[])
  {
   int n = ArraySize(h);
   if(n < 1) return 0;
   int d = BkColour(h[n - 1]);
   if(d == 0) return 0;
   int count = 1;
   while(count < n && BkColour(h[n - 1 - count]) == d) count++;
   return d * count;
  }

//--- часовая тройка: последние три свечи одного цвета, четвёртая с конца — нет (только первая тройка серии)
void BkTroikaH1(const BkBar &h[], const double price, const double dailySpeed, const double buffer, BkSetup &out)
  {
   BkNoSetup(out);
   int n = ArraySize(h);
   if(n < 4 || dailySpeed <= 0.0) return;
   int d = BkColour(h[n - 1]);
   if(d == 0 || BkColour(h[n - 2]) != d || BkColour(h[n - 3]) != d) return;
   if(BkColour(h[n - 4]) == d) return;
   double hi = MathMax(h[n - 1].h, MathMax(h[n - 2].h, h[n - 3].h));
   double lo = MathMin(h[n - 1].l, MathMin(h[n - 2].l, h[n - 3].l));
   double sl = d > 0 ? lo - buffer : hi + buffer;
   if(d * (price - sl) <= 0.0) return;          // гэп через экстремум тройки
   double step = dailySpeed / 3.0;
   out.valid = true;
   out.dir = d;
   out.sl = sl;
   out.tp = price + d * 3.0 * dailySpeed;       // TP3 = три дневных хода
   out.mode = 2;                                // шаг 1 → стоп на вход, шаг 2 → на цену шага 1
   out.a = step;
   out.b = 2.0 * step;
   out.c = step;
   out.signalTime = h[n - 3].t;
  }

#endif
