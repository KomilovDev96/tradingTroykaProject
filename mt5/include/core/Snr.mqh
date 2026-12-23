//+------------------------------------------------------------------+
//| «SNR-Квазимодо» и «Bias-SNR» (snrKvazimodo.ts)                     |
//+------------------------------------------------------------------+
#ifndef BK_CORE_SNR
#define BK_CORE_SNR

#include "Common.mqh"

#define SNR_MIN_BODY 0.4

struct SnrConfig
  {
   int    touchLimit;
   int    sweepLookback;
   int    returnCandles;
   int    levelAge;
   double slBufferAtr;
   double minRr;
  };

void SnrDefault(SnrConfig &k)
  {
   k.touchLimit = 2;
   k.sweepLookback = 12;
   k.returnCandles = 3;
   k.levelAge = 80;
   k.slBufferAtr = 0.2;
   k.minRr = 1.5;
  }

//--- 1 тренд вверх (выше максимумы и минимумы), -1 вниз, 0 нет
int SnrTrend(const BkBar &a[])
  {
   BkSwing hs[];
   BkSwing ls[];
   BkSwings(a, 0, ArraySize(a), true, 2, hs);
   BkSwings(a, 0, ArraySize(a), false, 2, ls);
   int nh = ArraySize(hs);
   int nl = ArraySize(ls);
   if(nh < 2 || nl < 2) return 0;
   if(hs[nh - 1].price > hs[nh - 2].price && ls[nl - 1].price > ls[nl - 2].price) return 1;
   if(hs[nh - 1].price < hs[nh - 2].price && ls[nl - 1].price < ls[nl - 2].price) return -1;
   return 0;
  }

struct SnrResult
  {
   int    stage;      // сколько проверок прошло у лучшего уровня (0..5)
   double level;
   long   levelTime;
  };

//--- поддержки под ценой (все свечи закрытые); лучший кандидат — дальше всех по проверкам
SnrResult SnrEvaluateBuy(const BkBar &m15[], const BkBar &h1[], const double price, const SnrConfig &cfg, BkSetup &out)
  {
   BkNoSetup(out);
   SnrResult best;
   best.stage = 0;
   best.level = 0.0;
   best.levelTime = 0;
   int n15 = ArraySize(m15);
   int n1 = ArraySize(h1);
   double atrH1 = BkAtrN(h1, n1, 14);
   double atr15 = BkAtrN(m15, n15, 14);
   if(n15 == 0 || atr15 <= 0.0 || atrH1 <= 0.0 || n1 < 12) return best;
   BkBar last = m15[n15 - 1];
   double tol = 0.1 * atrH1;
   int base = MathMax(0, n1 - cfg.levelAge);
   BkSwing supports[];
   BkSwing highs[];
   BkSwings(h1, base, n1, false, 2, supports);
   BkSwings(h1, base, n1, true, 2, highs);
   bool hasTarget = false;
   double target = 0.0;
   for(int i = 0; i < ArraySize(highs); i++)
      if(highs[i].price > price && (!hasTarget || highs[i].price < target))
        {
         target = highs[i].price;
         hasTarget = true;
        }
   int from = MathMax(0, n15 - 1 - cfg.sweepLookback);
   bool found = false;
   double bestSl = 0.0;

   for(int s = 0; s < ArraySize(supports); s++)
     {
      double level = supports[s].price;
      bool dead = false;
      int touches = 0;
      for(int i = base + supports[s].index + 1; i < n1; i++)
        {
         if(h1[i].c < level - tol) dead = true;   // закрытие телом под уровнем
         if(h1[i].l <= level + tol) touches++;
        }
      if(dead || touches > cfg.touchLimit) continue;
      int stage = 1;
      double sl = 0.0;
      int k = -1;
      int j = -1;
      for(int a = from; a < n15 - 1 && j < 0; a++)
        {
         if(!(m15[a].l < level - 0.02 * atr15)) continue;
         for(int b = a; b <= MathMin(a + cfg.returnCandles, n15 - 2); b++)
            if(m15[b].c > level)
              {
               k = a;
               j = b;
               break;
              }
        }
      if(j >= 0)
        {
         double extreme = m15[k].l;
         for(int i = k; i <= j; i++) extreme = MathMin(extreme, m15[i].l);
         stage = 2;
         int o = -1;
         for(int a = j - 1; a >= MathMax(0, k - 2); a--)
            if(BkColour(m15[a]) < 0)
              {
               o = a;
               break;
              }
         if(o < 0 && BkColour(m15[k]) < 0) o = k;
         double mid = 0.0;
         if(o >= 0)
           {
            mid = m15[o].l + 0.5 * (m15[o].h - m15[o].l);
            if(mid >= extreme && mid <= level + atr15) stage = 3;
           }
         if(stage == 3 && last.t > m15[j].t)
           {
            double range = last.h - last.l;
            bool rejected = last.c > last.o && range > 0.0 && last.c - last.o >= SNR_MIN_BODY * range && last.l <= mid && last.c > mid;
            if(rejected)
              {
               stage = 4;
               double stop = extreme - cfg.slBufferAtr * atr15;
               double risk = price - stop;
               if(hasTarget && risk > 0.0 && target > price && (target - price) / risk >= cfg.minRr)
                 {
                  stage = 5;
                  sl = stop;
                 }
              }
           }
        }
      if(!found || stage > best.stage || (stage == best.stage && MathAbs(price - level) < MathAbs(price - best.level)))
        {
         found = true;
         best.stage = stage;
         best.level = level;
         best.levelTime = supports[s].t;
         bestSl = sl;
        }
     }
   if(found && best.stage == 5)
     {
      out.valid = true;
      out.dir = 1;
      out.sl = bestSl;
      out.tp = target;
      out.signalTime = last.t;
     }
   return best;
  }

//--- одна сторона на настоящих ценах (SELL — на перевёрнутых и обратно)
SnrResult SnrEvaluate(const int dir, const BkBar &m15[], const BkBar &h1[], const double price, const SnrConfig &cfg, BkSetup &out)
  {
   if(dir > 0) return SnrEvaluateBuy(m15, h1, price, cfg, out);
   BkBar m[];
   BkBar mh[];
   BkMirror(m15, m);
   BkMirror(h1, mh);
   SnrResult r = SnrEvaluateBuy(m, mh, -price, cfg, out);
   r.level = -r.level;
   if(out.valid)
     {
      out.dir = -1;
      out.sl = -out.sl;
      out.tp = -out.tp;
     }
   return r;
  }

#endif
