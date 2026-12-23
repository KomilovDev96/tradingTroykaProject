//+------------------------------------------------------------------+
//| «Банковская манипуляция» (bankSweep.ts)                            |
//+------------------------------------------------------------------+
#ifndef BK_CORE_BS
#define BK_CORE_BS

#include "Common.mqh"

#define BS_SWING      7
#define BS_ATR_MULT   1.5
#define BS_MEMORY     3
#define BS_GAP        5
#define BS_AVG_BODY   10

struct BsLast
  {
   long time;    // свеча прошлого сигнала (0 = не было)
   int  dir;
  };

//--- сильная свеча в сторону dir с закрытием за экстремумом предыдущей
bool BsDisplacement(const BkBar &a[], const int i, const int dir)
  {
   if(i < 1) return false;
   int from = MathMax(0, i - BS_AVG_BODY + 1);
   double sum = 0.0;
   for(int k = from; k <= i; k++) sum += MathAbs(a[k].c - a[k].o);
   double average = sum / (i - from + 1);
   BkBar c = a[i];
   double body = MathAbs(c.c - c.o);
   if(dir > 0) return c.c > c.o && body > average && c.c > a[i - 1].h;
   return c.c < c.o && body > average && c.c < a[i - 1].l;
  }

//--- вход по последней закрытой свече
void BsDetect(const BkBar &a[], const BsLast &last, BkSetup &out)
  {
   BkNoSetup(out);
   int n = ArraySize(a);
   int i = n - 1;
   if(i < BS_SWING * 2 + 3) return;
   double sweepDir[];
   ArrayResize(sweepDir, n * 2);
   bool hasHigh = false;
   bool hasLow = false;
   double high = 0.0;
   double low = 0.0;
   for(int j = 0; j < n; j++)
     {
      int p = j - BS_SWING;
      if(p >= BS_SWING)
        {
         bool isHigh = true;
         bool isLow = true;
         for(int m = 1; m <= BS_SWING && (isHigh || isLow); m++)
           {
            if(!(a[p].h > a[p - m].h && a[p].h >= a[p + m].h)) isHigh = false;
            if(!(a[p].l < a[p - m].l && a[p].l <= a[p + m].l)) isLow = false;
           }
         if(isHigh)
           {
            high = a[p].h;
            hasHigh = true;
           }
         if(isLow)
           {
            low = a[p].l;
            hasLow = true;
           }
        }
      sweepDir[2 * j] = hasLow && a[j].l < low && a[j].c > low ? 1.0 : 0.0;       // снят минимум → BUY
      sweepDir[2 * j + 1] = hasHigh && a[j].h > high && a[j].c < high ? 1.0 : 0.0; // снят максимум → SELL
     }
   for(int d = 0; d < 2; d++)
     {
      int dir = d == 0 ? 1 : -1;
      if(last.time != 0 && last.dir == dir) continue;                 // дважды подряд в одну сторону не входим
      if(last.time != 0 && a[i].t - last.time <= BS_GAP * 900) continue;
      bool swept = false;
      for(int j = i; j >= MathMax(0, i - BS_MEMORY) && !swept; j--) swept = sweepDir[2 * j + d] > 0.5;
      if(!swept || !BsDisplacement(a, i, dir)) continue;
      double distance = BkAtrN(a, n, 14) * BS_ATR_MULT;
      if(!(distance > 0.0)) return;
      out.valid = true;
      out.dir = dir;
      out.signalTime = a[i].t;
      out.mode = 2;                        // TP1 → стоп на вход, TP2 → стоп на TP1
      out.a = distance;
      out.b = 2.0 * distance;
      out.c = distance;
      return;
     }
  }

//--- стоп и TP3 считаются от цены исполнения
void BsPrice(BkSetup &s, const double price)
  {
   s.sl = price - s.dir * s.a;
   s.tp = price + s.dir * 3.0 * s.a;
  }

#endif
