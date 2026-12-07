module SettingsTest exposing (suite)

import Expect
import Json.Decode as Decode
import Json.Encode as Encode
import Settings exposing (HourFormat(..), Label(..), Position(..), Size(..))
import Test exposing (Test, describe, test)


defaults : Settings.Settings
defaults =
    Settings.default


decode : String -> Result Decode.Error Settings.Settings
decode =
    Decode.decodeString Settings.decoder


suite : Test
suite =
    describe "Settings"
        [ test "null yields the defaults" <|
            \_ -> decode "null" |> Expect.equal (Ok Settings.default)
        , test "a non-object yields the defaults" <|
            \_ -> decode "\"oops\"" |> Expect.equal (Ok Settings.default)
        , test "reads the stored JSON format" <|
            \_ ->
                decode """{"position":"bottom-left","hour12":"true","label":"city-offset","size":"l","seconds":true,"mirror":true,"autoStart":false,"autoHide":false}"""
                    |> Expect.equal
                        (Ok
                            { position = BottomLeft
                            , hourFormat = TwelveHour
                            , label = CityAndOffset
                            , size = Large
                            , seconds = True
                            , mirror = True
                            , autoStart = False
                            , autoHide = False
                            }
                        )
        , test "invalid or missing fields fall back to their defaults, one by one" <|
            \_ ->
                decode """{"position":"middle","hour12":false,"label":"abbr","seconds":"yes"}"""
                    |> Expect.equal (Ok { defaults | label = Abbreviation })
        , test "encode then decode round-trips" <|
            \_ ->
                let
                    settings =
                        { position = TopLeft, hourFormat = TwentyFourHour, label = NoLabel, size = Small, seconds = True, mirror = False, autoStart = False, autoHide = False }
                in
                settings
                    |> Settings.encode
                    |> Encode.encode 0
                    |> decode
                    |> Expect.equal (Ok settings)
        ]
