//+------------------------------------------------------------------+
//|                                      BrokerKillers_TroikaH1.mq5  |
//|  Советник «Долгосрочная (H1)» — Тройка на часовых свечах.         |
//|  Повторяет логику packages/strategy-engine/src/longTerm.ts.       |
//+------------------------------------------------------------------+
//
// Правила:
//  1. Три закрытые часовые свечи подряд одного цвета (только первая тройка серии: четвёртая и пятая
//     свеча того же цвета нового сигнала не дают).
//  2. Вход по рынку на открытии четвёртой свечи.
//  3. Стоп: минимум трёх свечей минус буфер (BUY) или максимум плюс буфер (SELL).
//  4. Скорость: дневной ход = среднее (High - Low) последних 8 закрытых дневных свечей (ADR).
//     Шаг = дневной ход / 3. Цели: 1x / 2x / 3x дневного хода от входа. TP3 = тейк-профит сделки.
//  5. Безубыток: цена дошла до шага 1 — стоп на вход; до шага 2 — стоп на цену шага 1.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Долгосрочная (H1): три часовые свечи в одну сторону, вход на открытии четвёртой, цели по среднему дневному ходу."

#include <Trade\Trade.mqh>

input group "Стратегия"
input int             InpAdrDays         = 8;          // Дней для среднего дневного хода (ADR)
input double          InpSlBuffer        = 1.0;        // Буфер стопа за экстремумом, в цене (1.0 = 1 доллар на золоте)
input bool            InpAllowBuy        = true;       // Разрешить BUY
input bool            InpAllowSell       = true;       // Разрешить SELL
input int             InpMaxPositions    = 1;          // Позиций одновременно (на неттинг-счёте всегда 1)
input double          InpMaxSpread       = 0.0;        // Макс. спред в цене при входе (0 = без ограничения)

input group "Торговля"
input double          InpFixedLot        = 0.10;       // Фиксированный лот (если риск = 0)
input double          InpRiskPercent     = 0.0;        // Риск на сделку, % от баланса (0 = фикс. лот)
input ulong           InpMagic           = 20261220;   // Magic number
input uint            InpDeviation       = 30;         // Допустимое проскальзывание, пунктов
input string          InpComment         = "BK TroikaH1"; // Комментарий к сделкам

input group "Отображение"
input bool            InpShowPanel       = true;       // Показывать статус в углу графика

#define PANEL "BKTH1_PANEL"

CTrade   g_trade;
datetime g_lastBar = 0;

//+------------------------------------------------------------------+
int OnInit()
  {
   g_trade.SetExpertMagicNumber(InpMagic);
   g_trade.SetDeviationInPoints(InpDeviation);
   g_trade.SetTypeFillingBySymbol(_Symbol);
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   ObjectDelete(0, PANEL);
   Comment("");
  }

//+------------------------------------------------------------------+
bool IsHedging()
  {
   return((ENUM_ACCOUNT_MARGIN_MODE)AccountInfoInteger(ACCOUNT_MARGIN_MODE) == ACCOUNT_MARGIN_MODE_RETAIL_HEDGING);
  }

int MyPositions()
  {
   int n = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if(PositionGetString(POSITION_SYMBOL) == _Symbol && (ulong)PositionGetInteger(POSITION_MAGIC) == InpMagic) n++;
     }
   return n;
  }

//--- +1 бычья, -1 медвежья, 0 доджи
int Dir(const int shift)
  {
   double o = iOpen(_Symbol, PERIOD_H1, shift), c = iClose(_Symbol, PERIOD_H1, shift);
   if(c > o) return 1;
   if(c < o) return -1;
   return 0;
  }

//--- средний (High - Low) последних InpAdrDays закрытых дневных свечей; 0 если истории мало
double DailySpeed()
  {
   if(Bars(_Symbol, PERIOD_D1) < InpAdrDays + 2) return 0.0;
   double sum = 0.0;
   for(int i = 1; i <= InpAdrDays; i++)
      sum += iHigh(_Symbol, PERIOD_D1, i) - iLow(_Symbol, PERIOD_D1, i);
   return sum / InpAdrDays;
  }

double NormLots(double lots)
  {
   double step = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   double mn = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN), mx = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
   if(step > 0) lots = MathFloor(lots / step) * step;
   return MathMin(mx, MathMax(mn, lots));
  }

double CalcLots(double slDistance)
  {
   if(InpRiskPercent <= 0.0 || slDistance <= 0.0) return NormLots(InpFixedLot);
   double tickSize = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE);
   double tickValue = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE);
   if(tickSize <= 0.0 || tickValue <= 0.0) return NormLots(InpFixedLot);
   double riskMoney = AccountInfoDouble(ACCOUNT_BALANCE) * InpRiskPercent / 100.0;
   double perLot = slDistance / tickSize * tickValue;
   return NormLots(riskMoney / perLot);
  }

//+------------------------------------------------------------------+
//| Вход на открытии новой часовой свечи                              |
//+------------------------------------------------------------------+
void TryEntry()
  {
   int maxPos = IsHedging() ? InpMaxPositions : 1;
   if(MyPositions() >= maxPos) return;

   // свечи 1,2,3 — три закрытые, одного цвета; свеча 4 — не того же цвета (только первая тройка серии)
   int d1 = Dir(1), d2 = Dir(2), d3 = Dir(3), d4 = Dir(4);
   if(d1 == 0 || d1 != d2 || d2 != d3) return;
   if(d4 == d1) return;
   if(d1 > 0 && !InpAllowBuy) return;
   if(d1 < 0 && !InpAllowSell) return;

   double speed = DailySpeed();
   if(speed <= 0.0) return;

   double hi = MathMax(iHigh(_Symbol, PERIOD_H1, 1), MathMax(iHigh(_Symbol, PERIOD_H1, 2), iHigh(_Symbol, PERIOD_H1, 3)));
   double lo = MathMin(iLow(_Symbol, PERIOD_H1, 1), MathMin(iLow(_Symbol, PERIOD_H1, 2), iLow(_Symbol, PERIOD_H1, 3)));
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK), bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   if(InpMaxSpread > 0.0 && ask - bid > InpMaxSpread) return;

   bool buy = d1 > 0;
   double entry = buy ? ask : bid;
   double sl = buy ? lo - InpSlBuffer : hi + InpSlBuffer;
   // гэп через экстремум тройки: стоп оказался бы не с той стороны входа
   if(buy ? (entry - sl <= 0.0) : (sl - entry <= 0.0)) return;
   double tp = buy ? entry + 3.0 * speed : entry - 3.0 * speed;
   sl = NormalizeDouble(sl, _Digits);
   tp = NormalizeDouble(tp, _Digits);

   double lots = CalcLots(MathAbs(entry - sl));
   // шаг запоминаем в комментарии позиции, чтобы вести стоп после перезапуска
   string comment = InpComment + " s=" + DoubleToString(speed / 3.0, 2);
   bool ok = buy ? g_trade.Buy(lots, _Symbol, 0.0, sl, tp, comment) : g_trade.Sell(lots, _Symbol, 0.0, sl, tp, comment);
   if(!ok) PrintFormat("TroikaH1: открыть %s не удалось: %d %s", buy ? "BUY" : "SELL", g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription());
   else PrintFormat("TroikaH1: %s %.2f по %.2f, SL %.2f, TP3 %.2f, шаг %.2f", buy ? "BUY" : "SELL", lots, entry, sl, tp, speed / 3.0);
  }

//+------------------------------------------------------------------+
//| Безубыток по шагам: шаг 1 -> стоп на вход, шаг 2 -> стоп на шаг 1 |
//+------------------------------------------------------------------+
double StepFromComment(const string comment)
  {
   int p = StringFind(comment, " s=");
   if(p < 0) return 0.0;
   return StringToDouble(StringSubstr(comment, p + 3));
  }

void ManagePositions()
  {
   double point = SymbolInfoDouble(_Symbol, SYMBOL_POINT);
   long stopsLevel = SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL);
   double minDist = stopsLevel * point;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if(PositionGetString(POSITION_SYMBOL) != _Symbol || (ulong)PositionGetInteger(POSITION_MAGIC) != InpMagic) continue;

      double step = StepFromComment(PositionGetString(POSITION_COMMENT));
      if(step <= 0.0) continue;
      bool buy = PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY;
      double entry = PositionGetDouble(POSITION_PRICE_OPEN);
      double sl = PositionGetDouble(POSITION_SL), tp = PositionGetDouble(POSITION_TP);
      double price = buy ? SymbolInfoDouble(_Symbol, SYMBOL_BID) : SymbolInfoDouble(_Symbol, SYMBOL_ASK);
      double sign = buy ? 1.0 : -1.0;

      int stage = (sign * (price - entry) >= 2.0 * step) ? 2 : (sign * (price - entry) >= step ? 1 : 0);
      if(stage == 0) continue;
      double want = NormalizeDouble(stage == 2 ? entry + sign * step : entry, _Digits);
      // стоп только в сторону прибыли
      if(buy ? (want <= sl) : (sl > 0.0 && want >= sl)) continue;
      // брокер не принимает стоп слишком близко к цене: попробуем на следующем тике
      if(minDist > 0.0 && MathAbs(price - want) < minDist) continue;
      if(!g_trade.PositionModify(ticket, want, tp))
         PrintFormat("TroikaH1: стоп %I64u не сдвинут: %d %s", ticket, g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription());
     }
  }

//+------------------------------------------------------------------+
void DrawPanel()
  {
   if(!InpShowPanel) return;
   double speed = DailySpeed();
   string t = StringFormat("Тройка H1 | дневной ход %.2f | шаг %.2f | позиций %d | свечи 1-3: %d %d %d",
                           speed, speed / 3.0, MyPositions(), Dir(3), Dir(2), Dir(1));
   Comment(t);
  }

void OnTick()
  {
   ManagePositions();
   datetime bar = iTime(_Symbol, PERIOD_H1, 0);
   if(bar != 0 && bar != g_lastBar)
     {
      // первый тик после запуска только запоминает свечу: старую тройку не берём с опозданием
      if(g_lastBar != 0) TryEntry();
      g_lastBar = bar;
     }
   DrawPanel();
  }
//+------------------------------------------------------------------+
