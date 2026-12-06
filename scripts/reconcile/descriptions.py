"""Map known merchants and literal spending cues to safe, short descriptions."""
import re
import unicodedata
from functools import lru_cache

# Only these labels leave the local normalization stage. Raw bank memo and
# participant strings may be names, account references, or street addresses.
MERCHANTS = (
    (r"\bica(?: maxi| kvantum| nara| supermarket)?\b", "ICA groceries"),
    (r"\b(?:lidl|wil(?:ly|li)s|hemkop|coop|city gross|mathem)\b", None),
    (r"\b(?:biedronka|zabka|carrefour|aldi|auchan|netto|allegro)\b", None),
    (r"\b(?:indomaret|alfamart|hypermart|super indo|transmart)\b", None),
    (r"\b(?:sl|storstockholms(?: lokaltrafik)?|stockholm(?:\s+\w+){0,3}\s+trafik)\b", "Stockholm transit"),
    (r"\b(?:sj ab|sj tag|mtrx|snalltaget)\b", "Train ticket"),
    (r"\b(?:lime|voi|tier scooter|ryde)\b", "Scooter ride"),
    (r"\b(?:uber eats|foodora|wolt|grabfood|gofood)\b", "Food delivery"),
    (r"\b(?:uber|bolt|grab|gojek|bluebird)\b", "Ride fare"),
    (r"\b(?:ryanair|norwegian|sas|airasia|garuda|finnair|wizz air|lot polish|emirates|qatar airways|lufthansa|klm|british airways|turkish airlines|etihad)\b", "Airfare"),
    (r"\b(?:apple store|apple\.com|apple services|macbook)\b", "Apple purchase"),
    (r"\b(?:spotify|netflix|youtube premium|disney plus|hbo max|chatgpt|openai)\b", None),
    (r"\b(?:mcdonald|burger king|max burgers|kfc|subway|espresso house|starbucks|pressbyran|7 eleven)\b", None),
    (r"\b(?:systembolaget|apoteket|apotea|kronans apotek|ikea|clas ohlson|elgiganten|power sverige|biltema|stadium|intersport|decathlon|zara|uniqlo|amazon|zalando|sellpy|vinted|tradera)\b", None),
    (r"\b(?:booking\.com|airbnb|hotels\.com)\b", "Accommodation"),
    (r"\b(?:padel|playtomic|matchi)\b", "Padel court"),
    (r"\b(?:fitness24seven|sats|nordic wellness|friskis)\b", "Gym"),
    (r"\b(?:easypark|parkster|aimo park)\b", "Parking"),
    (r"\b(?:circle k|okq8|preem|shell|st1)\b", "Fuel"),
    (r"\b(?:postnord|dhl|instabox|bring)\b", "Parcel delivery"),
    (r"\b(?:telia|tele2|telenor|comviq|hallon|fello)\b", "Phone service"),
    (r"\bbrod salt\b", "Bakery purchase"),
    (r"\b(?:steam|playstation|nintendo|xbox)\b", "Gaming purchase"),
    (r"\b(?:market|sklep|spozywczy|piekarnia)\b", "Groceries"),
    (r"\btokopedia\b", "Tokopedia purchase"),
    (r"\barlanda\b", "Airport purchase"),
    (r"\bvasttrafik\b", "Västtrafik transport"),
    (r"\b(?:filmstaden)\b", "Cinema ticket"),
    (r"\bclasohlson\b", "Clas Ohlson purchase"),
    (r"\bxxl\b", "Sports purchase"),
    (r"\b(?:apotekhjartat|apotek hjartat|rossmann)\b", "Pharmacy purchase"),
)
PURPOSES = (
    (r"\b(?:macbook|laptop)\b", "Laptop purchase"),
    (r"\b(?:kiruna|flight|flights|plane|flyg)\b", "Airfare"),
    (r"\b(?:padel|tennis|badminton|court)\b", "Court booking"),
    (r"\b(?:train|metro|transport|pendel|bus|buss|ticket|tram|transportation)\b", "Transport"),
    (r"\b(?:grocery|groceries|livsmedel|supermarket|matbutik)\b", "Groceries"),
    (r"\b(?:dinner|lunch|breakfast|restaurant|restaurang|takeaway|food|meal|mat|pizza|sushi)\b", "Meal"),
    (r"\b(?:grill|matbar|bar och kok|pizzeria|bistro|gastropub|burger)\b", "Meal"),
    (r"\b(?:coffee|cafe|fika|kaffe|choco|choklad|bakery)\b", "Coffee or snack"),
    (r"\b(?:pharmacy|medical|medicine|health|vard|apotek)\b", "Health purchase"),
    (r"\b(?:hotel|hostel|accommodation|lodging)\b", "Accommodation"),
    (r"\b(?:clothes|clothing|shoes|fashion|klader)\b", "Clothing"),
    (r"\b(?:sauna|museum|cinema|bio|kultur|concert|entertainment|event)\b", "Entertainment"),
    (r"\b(?:homeware|furniture|household|inredning)\b", "Household purchase"),
    (r"\b(?:mobile|phone|subscription|bredband|telekom)\b", "Subscription"),
    (r"\b(?:gift|present)\b", "Gift"),
    (r"\b(?:haircut|frisor|barber)\b", "Haircut"),
    (r"\b(?:parking|parkering)\b", "Parking"),
    (r"\b(?:fuel|bensin|gasoline|petrol)\b", "Fuel"),
    (r"\b(?:shopping|retail|inkop)\b", "Shopping"),
)


@lru_cache(maxsize=None)
def normalized(text):
    folded = unicodedata.normalize("NFKD", text.casefold())
    return re.sub(r"[^a-z0-9.]+", " ", "".join(c for c in folded if not unicodedata.combining(c))).strip()


@lru_cache(maxsize=8192)
def _labels(merged, include_purpose):
    found = []
    for pattern, label in MERCHANTS + (PURPOSES if include_purpose else ()):
        match = re.search(pattern, merged)
        if match:
            name = label or match[0].title()
            if name not in found:
                found.append(name)
    return tuple(found)


def labels(*texts, include_purpose=True):
    merged = " ".join(normalized(text) for text in texts if text)
    return _labels(merged, include_purpose)
