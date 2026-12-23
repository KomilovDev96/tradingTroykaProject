//+------------------------------------------------------------------+
//| Общие расчёты стратегий. Файлы core\ не обращаются к терминалу:   |
//| их переводит в JavaScript и сверяет с движком сайта mt5/test.     |
//+------------------------------------------------------------------+
#ifndef BK_CORE_COMMON
#define BK_CORE_COMMON

#include "..\BkSetup.mqh"

struct BkSwing
  {
   int    index;
   long   t;
   double price;   // экстремум по тени
   double body;    // экстремум по телу
  };

long BkDiv(const long x, const long y) { return x / y; }

//--- +1 бычья, -1 медвежья, 0 доджи
int BkColour(const BkBar &x)
  {
   if(x.c > x.o) return 1;
   if(x.c < x.o) return -1;
   return 0;
  }

//--- средний истинный диапазон последних period свечей среди первых count
double BkAtrN(const BkBar &a[], const int count, const int period)
  {
   int from = MathMax(1, count - period);
   double sum = 0.0;
   for(int i = from; i < count; i++)
     {
      double prev = a[i - 1].c;
      sum += MathMax(a[i].h - a[i].l, MathMax(MathAbs(a[i].h - prev), MathAbs(a[i].l - prev)));
     }
   return count > from ? sum / (count - from) : 0.0;
  }

//--- свечи вверх ногами: SELL ищется тем же кодом, что и BUY
void BkMirror(const BkBar &src[], BkBar &dst[])
  {
   int n = ArraySize(src);
   ArrayResize(dst, n);
   for(int i = 0; i < n; i++)
     {
      dst[i].t = src[i].t;
      dst[i].o = -src[i].o;
      dst[i].h = -src[i].l;
      dst[i].l = -src[i].h;
      dst[i].c = -src[i].c;
     }
  }

//--- вершины (high) или впадины: свеча бьёт по strength свечей с каждой стороны, среди свечей [from, to)
void BkSwings(const BkBar &a[], const int from, const int to, const bool high, const int strength, BkSwing &out[])
  {
   ArrayResize(out, 0, 128);
   int found = 0;
   for(int j = from + strength; j + strength < to; j++)
     {
      double v = high ? a[j].h : a[j].l;
      bool pivot = true;
      for(int m = 1; m <= strength && pivot; m++)
        {
         if(high)
           {
            if(!(v > a[j - m].h && v >= a[j + m].h)) pivot = false;
           }
         else
           {
            if(!(v < a[j - m].l && v <= a[j + m].l)) pivot = false;
           }
        }
      if(!pivot) continue;
      ArrayResize(out, found + 1, 128);
      out[found].index = j - from;
      out[found].t = a[j].t;
      out[found].price = v;
      out[found].body = high ? MathMax(a[j].o, a[j].c) : MathMin(a[j].o, a[j].c);
      found++;
     }
  }

void BkNoSetup(BkSetup &s)
  {
   s.valid = false;
   s.dir = 0;
   s.sl = 0.0;
   s.tp = 0.0;
   s.mode = 0;
   s.a = 0.0;
   s.b = 0.0;
   s.c = 0.0;
   s.signalTime = 0;
  }

#endif
