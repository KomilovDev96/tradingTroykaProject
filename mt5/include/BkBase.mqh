//+------------------------------------------------------------------+
//| BkBase.mqh — общие настройки, свечи и время советников            |
//| Brokers Killers. До подключения задаются BK_NAME, BK_MAGIC,       |
//| BK_TAG и при необходимости BK_DEF_MAXPOS.                          |
//+------------------------------------------------------------------+
#ifndef BK_BASE_MQH
#define BK_BASE_MQH

#include "BkSetup.mqh"

#ifndef BK_DEF_MAXPOS
#define BK_DEF_MAXPOS 1
#endif
#ifndef BK_DEF_NEWS_BEFORE
#define BK_DEF_NEWS_BEFORE 20
#endif
#ifndef BK_DEF_NEWS_AFTER
#define BK_DEF_NEWS_AFTER 15
#endif

input group "Торговля"
input bool   InpEnableTrading = true;          // Открывать сделки (кнопка на панели)
input double InpFixedLot      = 0.01;          // Фиксированный лот (если риск = 0)
input double InpRiskPercent   = 0.0;           // Риск на сделку, % от баланса (0 = фикс. лот)
input bool   InpAllowBuy      = true;          // Разрешить BUY
input bool   InpAllowSell     = true;          // Разрешить SELL
input int    InpMaxPositions  = BK_DEF_MAXPOS; // Позиций одновременно (на неттинг-счёте всегда 1)
input double InpMaxSpread     = 0.0;           // Макс. спред в цене при входе (0 = без ограничения)
input ulong  InpMagic         = BK_MAGIC;      // Magic number (свой у каждого графика)
input uint   InpDeviation     = 30;            // Допустимое проскальзывание, пунктов
input group "Инструмент, время, новости"
input double InpUnit          = 0.0;           // Цена «одного пункта золота» (0 = по названию символа)
input int    InpUtcOffset     = 99;            // Часовой пояс сервера брокера, UTC+ (99 = определить самому)
input int    InpNewsBefore    = BK_DEF_NEWS_BEFORE;            // Не входить за N минут до важной новости (0 = выкл.)
input int    InpNewsAfter     = BK_DEF_NEWS_AFTER;             // ...и N минут после неё
input group "Панель"
input bool   InpShowPanel     = true;          // Показывать панель настроек на графике
input group "Рисунок на графике"
input bool   InpDrawTrades    = true;          // Рисовать сигнал, вход, стоп, цель и выход
input int    InpPastTrades    = 0;             // Сколько прошлых сделок показывать (0 — только открытые)

long   g_bkOffset = 0;    // сервер минус UTC, секунды
double g_bkUnit   = 1.0;  // цена одного «пункта золота» для этого символа
string g_bkStatus = "Запуск";
string g_bkInfo   = "";   // вторая строка статуса на панели

//+------------------------------------------------------------------+
void BkDetectOffset()
  {
   if(InpUtcOffset != 99)
     {
      g_bkOffset = (long)InpUtcOffset * 3600;
      return;
     }
   string key = "BKUTC." + AccountInfoString(ACCOUNT_SERVER);
   if(!MQLInfoInteger(MQL_TESTER) && TerminalInfoInteger(TERMINAL_CONNECTED))
     {
      double diff = (double)((long)TimeTradeServer() - (long)TimeGMT());
      g_bkOffset = (long)MathRound(diff / 1800.0) * 1800;
      if(MathAbs((double)g_bkOffset) <= 14 * 3600)
        {
         GlobalVariableSet(key, (double)g_bkOffset);
         return;
        }
     }
   g_bkOffset = GlobalVariableCheck(key) ? (long)GlobalVariableGet(key) : 0;
  }

long BkNowUtc() { return (long)TimeCurrent() - g_bkOffset; }

//--- «пункт золота» для символа; 0 = символ незнакомый
double BkAutoUnit()
  {
   string s = _Symbol;
   StringToUpper(s);
   if(StringFind(s, "XAU") >= 0 || StringFind(s, "GOLD") >= 0) return 1.0;
   if(StringFind(s, "BTC") >= 0) return 24.5;
   if(StringFind(s, "ETH") >= 0) return 0.72;
   if(StringFind(s, "EURUSD") >= 0) return 0.00006;
   if(StringFind(s, "GBPUSD") >= 0) return 0.00007;
   if(StringFind(s, "USDJPY") >= 0) return 0.0073;
   if(StringFind(s, "GBPJPY") >= 0) return 0.0117;
   if(StringFind(s, "EURJPY") >= 0) return 0.0092;
   return 0.0;
  }

//--- цена одного пипса (для «30мин Тройки»)
double BkPipSize()
  {
   string s = _Symbol;
   StringToUpper(s);
   if(StringFind(s, "XAU") >= 0 || StringFind(s, "GOLD") >= 0 || StringFind(s, "BTC") >= 0) return 1.0;
   if(StringFind(s, "ETH") >= 0) return 0.1;
   if(StringFind(s, "JPY") >= 0) return 0.01;
   return 0.0001;
  }

//+------------------------------------------------------------------+
//| Закрытые свечи таймфрейма, старые первыми, время в UTC            |
//+------------------------------------------------------------------+
int BkLoad(const ENUM_TIMEFRAMES tf, const int count, BkBar &out[], const bool forming = false)
  {
   MqlRates r[];
   ArraySetAsSeries(r, false);
   int got = CopyRates(_Symbol, tf, forming ? 0 : 1, count, r);
   if(got <= 0)
     {
      ArrayResize(out, 0);
      return 0;
     }
   ArrayResize(out, got);
   for(int i = 0; i < got; i++)
     {
      out[i].t = (long)r[i].time - g_bkOffset;
      out[i].o = r[i].open;
      out[i].h = r[i].high;
      out[i].l = r[i].low;
      out[i].c = r[i].close;
     }
   return got;
  }

//--- суббота и воскресенье не считаются отдельными днями (кроме криптовалют): воскресная свеча в пару часов исказила бы расчёты
bool BkSkipDay(const long bucket)
  {
   string s = _Symbol;
   StringToUpper(s);
   if(StringFind(s, "BTC") >= 0 || StringFind(s, "ETH") >= 0) return false;
   long weekday = (bucket / 86400 + 4) % 7;   // 0 — воскресенье
   return weekday == 0 || weekday == 6;
  }

//--- H4 и D1 с границами по UTC (как на сайте), собранные из часовых свечей
int BkLoadUtc(const int seconds, const int count, BkBar &out[])
  {
   BkBar h1[];
   int got = BkLoad(PERIOD_H1, count * (seconds / 3600) + 72, h1);
   ArrayResize(out, 0, 1024);
   int n = 0;
   for(int i = 0; i < got; i++)
     {
      long bucket = h1[i].t - (h1[i].t % seconds);
      if(seconds == 86400 && BkSkipDay(bucket)) continue;
      if(n > 0 && out[n - 1].t == bucket)
        {
         out[n - 1].h = MathMax(out[n - 1].h, h1[i].h);
         out[n - 1].l = MathMin(out[n - 1].l, h1[i].l);
         out[n - 1].c = h1[i].c;
         continue;
        }
      ArrayResize(out, n + 1, 1024);
      out[n].t = bucket;
      out[n].o = h1[i].o;
      out[n].h = h1[i].h;
      out[n].l = h1[i].l;
      out[n].c = h1[i].c;
      n++;
     }
   if(n > 0 && out[n - 1].t + seconds > BkNowUtc()) n--;   // ещё не закрылась
   int drop = n - count;
   if(drop > 0)
     {
      for(int i = 0; i < count; i++) out[i] = out[i + drop];
      n = count;
     }
   ArrayResize(out, n);
   return n;
  }

//--- первый тик новой свечи (самый первый вызов только запоминает свечу)
bool BkNewBar(const ENUM_TIMEFRAMES tf, datetime &last)
  {
   datetime bar = iTime(_Symbol, tf, 0);
   if(bar == 0 || bar == last) return false;
   bool fresh = last != 0;
   last = bar;
   return fresh;
  }

//--- свеча, открывшаяся в UTC-время t, закрылась не больше maxAge секунд назад
bool BkFresh(const long t, const int seconds, const int maxAge)
  {
   long age = BkNowUtc() - (t + seconds);
   return age >= 0 && age <= maxAge;
  }

//--- средний дневной ход: (High − Low) последних days закрытых дней (по UTC); 0, если истории мало
double BkDailySpeed(const int days)
  {
   BkBar d[];
   if(days < 1 || BkLoadUtc(86400, days, d) < days) return 0.0;
   double sum = 0.0;
   for(int i = 0; i < days; i++) sum += d[i].h - d[i].l;
   return sum / days;
  }

//+------------------------------------------------------------------+
//| Важные новости из календаря MT5 (в тестере не работает)           |
//+------------------------------------------------------------------+
bool BkNewsBlocked()
  {
   if((InpNewsBefore <= 0 && InpNewsAfter <= 0) || MQLInfoInteger(MQL_TESTER)) return false;
   static datetime checked = 0;
   static bool blocked = false;
   datetime now = TimeTradeServer();
   if(now - checked < 30) return blocked;
   checked = now;
   blocked = false;
   string cur[2];
   cur[0] = SymbolInfoString(_Symbol, SYMBOL_CURRENCY_BASE);
   cur[1] = SymbolInfoString(_Symbol, SYMBOL_CURRENCY_PROFIT);
   for(int k = 0; k < 2 && !blocked; k++)
     {
      if(StringLen(cur[k]) != 3 || cur[k] == "XAU" || cur[k] == "BTC" || cur[k] == "ETH") continue;
      MqlCalendarValue values[];
      if(!CalendarValueHistory(values, now - InpNewsAfter * 60, now + InpNewsBefore * 60, NULL, cur[k])) continue;
      for(int i = 0; i < ArraySize(values) && !blocked; i++)
        {
         MqlCalendarEvent e;
         if(CalendarEventById(values[i].event_id, e) && e.importance == CALENDAR_IMPORTANCE_HIGH) blocked = true;
        }
     }
   return blocked;
  }

#endif
