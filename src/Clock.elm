module Clock exposing
    ( Reading
    , cityFromTimeZone
    , formatLabel
    , formatTime
    , readingDecoder
    , utcOffset
    )

{-| Time and label formatting for the clock badge.

The browser's `Intl` API (in JS) reads the wall-clock time in the participant's time zone
and sends it here as a `Reading`; everything shown on screen is derived from it in Elm.

-}

import Json.Decode as Decode exposing (Decoder)
import Settings exposing (HourFormat(..), Label(..))


{-| The current wall-clock time in the participant's time zone.
-}
type alias Reading =
    { hour : Int -- 0-23
    , minute : Int
    , second : Int
    , offsetMinutes : Int -- offset from UTC, e.g. 120 for UTC+2
    , abbreviation : String -- e.g. "CEST", "PDT", "GMT+2", as the browser names it
    , prefers12Hour : Bool -- the system locale's default hour cycle
    }


readingDecoder : Decoder Reading
readingDecoder =
    Decode.map6 Reading
        (Decode.field "hour" Decode.int)
        (Decode.field "minute" Decode.int)
        (Decode.field "second" Decode.int)
        (Decode.field "offsetMinutes" Decode.int)
        (Decode.field "abbreviation" Decode.string)
        (Decode.field "prefers12Hour" Decode.bool)


{-| "14:05", "14:05:42", "2:05 PM" or "2:05:42 PM".
-}
formatTime : HourFormat -> Bool -> Reading -> String
formatTime hourFormat showSeconds reading =
    let
        use12Hour =
            case hourFormat of
                Auto ->
                    reading.prefers12Hour

                TwelveHour ->
                    True

                TwentyFourHour ->
                    False

        secondsPart =
            if showSeconds then
                ":" ++ pad2 reading.second

            else
                ""
    in
    if use12Hour then
        String.fromInt (to12Hour reading.hour)
            ++ ":"
            ++ pad2 reading.minute
            ++ secondsPart
            ++ (if reading.hour < 12 then
                    " AM"

                else
                    " PM"
               )

    else
        pad2 reading.hour ++ ":" ++ pad2 reading.minute ++ secondsPart


formatLabel : Label -> String -> Reading -> String
formatLabel label timeZone reading =
    case label of
        NoLabel ->
            ""

        Abbreviation ->
            reading.abbreviation

        Offset ->
            utcOffset reading.offsetMinutes

        CityAndOffset ->
            cityFromTimeZone timeZone ++ " · " ++ utcOffset reading.offsetMinutes

        City ->
            cityFromTimeZone timeZone


{-| "Europe/Paris" -> "Paris", "America/Argentina/Buenos\_Aires" -> "Buenos Aires"
-}
cityFromTimeZone : String -> String
cityFromTimeZone timeZone =
    timeZone
        |> String.split "/"
        |> List.reverse
        |> List.head
        |> Maybe.withDefault timeZone
        |> String.replace "_" " "


{-| 120 -> "UTC+2", -420 -> "UTC-7", 330 -> "UTC+5:30", 0 -> "UTC"
-}
utcOffset : Int -> String
utcOffset offsetMinutes =
    let
        sign =
            if offsetMinutes < 0 then
                "-"

            else
                "+"

        hours =
            abs offsetMinutes // 60

        minutes =
            modBy 60 (abs offsetMinutes)
    in
    if offsetMinutes == 0 then
        "UTC"

    else if minutes == 0 then
        "UTC" ++ sign ++ String.fromInt hours

    else
        "UTC" ++ sign ++ String.fromInt hours ++ ":" ++ pad2 minutes


to12Hour : Int -> Int
to12Hour hour =
    case modBy 12 hour of
        0 ->
            12

        h ->
            h


pad2 : Int -> String
pad2 n =
    String.padLeft 2 '0' (String.fromInt n)
