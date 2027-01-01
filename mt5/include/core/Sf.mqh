//+------------------------------------------------------------------+
//| «SnR Strategy» (snrStrategy.ts): GAP SNR, направление 4ч и 1ч     |
//+------------------------------------------------------------------+
#ifndef BK_CORE_SF
#define BK_CORE_SF

#include "Common.mqh"

#define SF_MIN_BODY  0.5
#define SF_DOJI_BODY 0.25
#define SF_MAX_AGE   200
#define SF_SL_ATR    0.1
#define SF_ATR_N     14

struct SfLevel
  {
   bool   ok;
   int    dir;     // 1 = поддержка (BUY), -1 = сопротивление (SELL)
   double price;
   double limit;
   long   time;    // импульсная свеча, создавшая уровень
  };

double SfBody(const BkBar &x)
  {
   if(x.h > x.l) return MathAbs(x.c - x.o) / (x.h - x.l);
   return 0.0;
  }

//--- уровень, который завершает свеча i (импульсная свеча пары одного цвета, между ними может быть доджи)
void SfLevelAt(const BkBar &a[], const int i, SfLevel &lv)
  {
   lv.ok = false;
   if(i < 1 || SfBody(a[i]) < SF_MIN_BODY) return;
   int s = BkColour(a[i]);
   int first = i - 1;
   bool doji = SfBody(a[i - 1]) <= SF_DOJI_BODY;
   if(doji) first = i - 2;
   if(first < 0 || s == 0 || BkColour(a[first]) != s || (a[i].c - a[first].c) * s <= 0.0) return;
   double limit = a[first].c;
   if(s > 0)
     {
      limit = MathMin(limit, a[i].l);
      if(doji) limit = MathMin(limit, a[i - 1].l);
     }
   else
     {
      limit = MathMax(limit, a[i].h);
      if(doji) limit = MathMax(limit, a[i - 1].h);
     }
   lv.ok = true;
   lv.dir = s;
   lv.price = a[first].c;
   lv.limit = limit;
   lv.time = a[i].t;
  }

//--- направление: +1 / -1 по тому, чей свежий уровень пробит последним; 0 — ещё не было пробоя
int SfStory(const BkBar &a[])
  {
   double bull[];
   double bear[];
   int nBull = 0;
   int nBear = 0;
   int story = 0;
   int n = ArraySize(a);
   for(int i = 0; i < n; i++)
     {
      double c = a[i].c;
      // поддержки: закрытие ниже последней разворачивает вниз
      if(nBull > 0 && c < bull[nBull - 1]) story = -1;
      int keep = 0;
      for(int j = 0; j < nBull; j++)
         if(!(c < bull[j])) { bull[keep] = bull[j]; keep++; }
      nBull = keep;
      // сопротивления: закрытие выше последнего разворачивает вверх
      if(nBear > 0 && c > bear[nBear - 1]) story = 1;
      keep = 0;
      for(int j = 0; j < nBear; j++)
         if(!(c > bear[j])) { bear[keep] = bear[j]; keep++; }
      nBear = keep;
      SfLevel lv;
      SfLevelAt(a, i, lv);
      if(!lv.ok) continue;
      if(lv.dir > 0)
        {
         ArrayResize(bull, nBull + 1, 256);
         bull[nBull] = lv.price;
         nBull++;
        }
      else
        {
         ArrayResize(bear, nBear + 1, 256);
         bear[nBear] = lv.price;
         nBear++;
        }
     }
   return story;
  }

//--- первая свеча после made, дошедшая до уровня; -1 пока уровень свежий
int SfFirstTouch(const BkBar &a[], const int dir, const double price, const int made)
  {
   int n = ArraySize(a);
   for(int i = made + 1; i < n; i++)
     {
      if(dir > 0 && a[i].l <= price) return i;
      if(dir < 0 && a[i].h >= price) return i;
     }
   return -1;
  }

//--- вход по последней закрытой часовой свече; h1 и h4 — только закрытые свечи. s.tp не задаётся: он от цены входа
void SfDetect(const BkBar &h1[], const BkBar &h4[], BkSetup &s, SfLevel &found)
  {
   BkNoSetup(s);
   found.ok = false;
   int last = ArraySize(h1) - 1;
   if(last < 2) return;
   int dir = SfStory(h4);
   if(dir == 0 || SfStory(h1) != dir) return;
   int from = MathMax(0, last - SF_MAX_AGE);
   for(int i = last - 1; i >= from; i--)
     {
      SfLevel lv;
      SfLevelAt(h1, i, lv);
      if(!lv.ok || lv.dir != dir || SfFirstTouch(h1, dir, lv.price, i) != last) continue;
      // отскок: закрытие вернулось на свою сторону уровня
      if((h1[last].c - lv.price) * dir <= 0.0) continue;
      double buffer = SF_SL_ATR * BkAtrN(h1, last + 1, SF_ATR_N);
      s.valid = true;
      s.dir = dir;
      s.sl = lv.limit - dir * buffer;
      s.signalTime = h1[last].t;
      found.ok = true;
      found.dir = lv.dir;
      found.price = lv.price;
      found.limit = lv.limit;
      found.time = lv.time;
      return;
     }
  }

#endif
