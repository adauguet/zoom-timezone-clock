module ClockTest exposing (suite)

import Clock exposing (Reading)
import Expect
import Settings exposing (HourFormat(..), Label(..))
import Test exposing (Test, describe, test)


{-| 14:34:56 in Paris in summer (UTC+2, CEST), on a system that prefers 24-hour time.
-}
parisSummer : Reading
parisSummer =
    { hour = 14, minute = 34, second = 56, offsetMinutes = 120, abbreviation = "CEST", prefers12Hour = False }


at : Int -> Int -> Reading
at hour minute =
    { parisSummer | hour = hour, minute = minute }


suite : Test
suite =
    describe "Clock"
        [ describe "formatTime"
            [ test "24-hour" <|
                \_ -> Clock.formatTime TwentyFourHour False parisSummer |> Expect.equal "14:34"
            , test "24-hour with seconds" <|
                \_ -> Clock.formatTime TwentyFourHour True parisSummer |> Expect.equal "14:34:56"
            , test "24-hour pads midnight" <|
                \_ -> Clock.formatTime TwentyFourHour False (at 0 4) |> Expect.equal "00:04"
            , test "12-hour afternoon" <|
                \_ -> Clock.formatTime TwelveHour False parisSummer |> Expect.equal "2:34 PM"
            , test "12-hour with seconds" <|
                \_ -> Clock.formatTime TwelveHour True parisSummer |> Expect.equal "2:34:56 PM"
            , test "12-hour morning" <|
                \_ -> Clock.formatTime TwelveHour False (at 5 34) |> Expect.equal "5:34 AM"
            , test "12-hour midnight is 12 AM" <|
                \_ -> Clock.formatTime TwelveHour False (at 0 4) |> Expect.equal "12:04 AM"
            , test "12-hour noon is 12 PM" <|
                \_ -> Clock.formatTime TwelveHour False (at 12 0) |> Expect.equal "12:00 PM"
            , test "auto follows a 24-hour system" <|
                \_ -> Clock.formatTime Auto False parisSummer |> Expect.equal "14:34"
            , test "auto follows a 12-hour system" <|
                \_ -> Clock.formatTime Auto False { parisSummer | prefers12Hour = True } |> Expect.equal "2:34 PM"
            ]
        , describe "utcOffset"
            [ test "positive whole hours" <| \_ -> Clock.utcOffset 120 |> Expect.equal "UTC+2"
            , test "winter Paris" <| \_ -> Clock.utcOffset 60 |> Expect.equal "UTC+1"
            , test "negative" <| \_ -> Clock.utcOffset -420 |> Expect.equal "UTC-7"
            , test "half hours" <| \_ -> Clock.utcOffset 330 |> Expect.equal "UTC+5:30"
            , test "negative half hours" <| \_ -> Clock.utcOffset -210 |> Expect.equal "UTC-3:30"
            , test "quarter hours" <| \_ -> Clock.utcOffset 345 |> Expect.equal "UTC+5:45"
            , test "UTC itself" <| \_ -> Clock.utcOffset 0 |> Expect.equal "UTC"
            ]
        , describe "cityFromTimeZone"
            [ test "simple" <| \_ -> Clock.cityFromTimeZone "Europe/Paris" |> Expect.equal "Paris"
            , test "nested, with underscores" <| \_ -> Clock.cityFromTimeZone "America/Argentina/Buenos_Aires" |> Expect.equal "Buenos Aires"
            , test "no region" <| \_ -> Clock.cityFromTimeZone "UTC" |> Expect.equal "UTC"
            ]
        , describe "formatLabel"
            [ test "none" <| \_ -> Clock.formatLabel NoLabel "Europe/Paris" parisSummer |> Expect.equal ""
            , test "city" <| \_ -> Clock.formatLabel City "Europe/Paris" parisSummer |> Expect.equal "Paris"
            , test "abbreviation" <| \_ -> Clock.formatLabel Abbreviation "Europe/Paris" parisSummer |> Expect.equal "CEST"
            , test "offset" <| \_ -> Clock.formatLabel Offset "Europe/Paris" parisSummer |> Expect.equal "UTC+2"
            , test "city and offset" <| \_ -> Clock.formatLabel CityAndOffset "Europe/Paris" parisSummer |> Expect.equal "Paris · UTC+2"
            ]
        ]
