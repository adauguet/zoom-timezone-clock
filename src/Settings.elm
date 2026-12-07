module Settings exposing
    ( HourFormat(..)
    , Label(..)
    , Position(..)
    , Settings
    , Size(..)
    , decoder
    , default
    , encode
    , hourFormatFromString
    , hourFormatToString
    , labelFromString
    , labelToString
    , positionFromString
    , positionToString
    , sizeFromString
    , sizeToString
    )

{-| Overlay settings shared by the sidebar and the camera overlay.

They are stored as JSON in localStorage and sent from the sidebar to the camera webview
through the Zoom SDK, so the string forms below must stay stable.

-}

import Json.Decode as Decode exposing (Decoder)
import Json.Encode as Encode


type alias Settings =
    { position : Position
    , hourFormat : HourFormat
    , label : Label
    , size : Size
    , seconds : Bool
    , mirror : Bool
    , autoStart : Bool
    , autoHide : Bool
    }


type Position
    = TopRight
    | TopLeft
    | BottomRight
    | BottomLeft


type HourFormat
    = Auto
    | TwentyFourHour
    | TwelveHour


type Label
    = City
    | Abbreviation
    | Offset
    | CityAndOffset
    | NoLabel


type Size
    = Small
    | Medium
    | Large


default : Settings
default =
    { position = TopRight
    , hourFormat = Auto
    , label = City
    , size = Medium
    , seconds = False
    , mirror = False
    , autoStart = True
    , autoHide = True
    }



-- JSON


{-| Never fails: any missing or invalid field falls back to its default, and anything that
is not an object yields the defaults.
-}
decoder : Decoder Settings
decoder =
    Decode.map8 Settings
        (fieldOr "position" (enum positionFromString) default.position)
        (fieldOr "hour12" (enum hourFormatFromString) default.hourFormat)
        (fieldOr "label" (enum labelFromString) default.label)
        (fieldOr "size" (enum sizeFromString) default.size)
        (fieldOr "seconds" Decode.bool default.seconds)
        (fieldOr "mirror" Decode.bool default.mirror)
        (fieldOr "autoStart" Decode.bool default.autoStart)
        (fieldOr "autoHide" Decode.bool default.autoHide)


encode : Settings -> Encode.Value
encode settings =
    Encode.object
        [ ( "position", Encode.string (positionToString settings.position) )
        , ( "hour12", Encode.string (hourFormatToString settings.hourFormat) )
        , ( "label", Encode.string (labelToString settings.label) )
        , ( "size", Encode.string (sizeToString settings.size) )
        , ( "seconds", Encode.bool settings.seconds )
        , ( "mirror", Encode.bool settings.mirror )
        , ( "autoStart", Encode.bool settings.autoStart )
        , ( "autoHide", Encode.bool settings.autoHide )
        ]


fieldOr : String -> Decoder a -> a -> Decoder a
fieldOr name fieldDecoder fallback =
    Decode.oneOf [ Decode.field name fieldDecoder, Decode.succeed fallback ]


enum : (String -> Maybe a) -> Decoder a
enum fromString =
    Decode.string
        |> Decode.andThen
            (\s ->
                case fromString s of
                    Just value ->
                        Decode.succeed value

                    Nothing ->
                        Decode.fail ("unknown value: " ++ s)
            )



-- STRING FORMS (storage, messages and the CSS data attributes)


positionToString : Position -> String
positionToString position =
    case position of
        TopRight ->
            "top-right"

        TopLeft ->
            "top-left"

        BottomRight ->
            "bottom-right"

        BottomLeft ->
            "bottom-left"


positionFromString : String -> Maybe Position
positionFromString s =
    case s of
        "top-right" ->
            Just TopRight

        "top-left" ->
            Just TopLeft

        "bottom-right" ->
            Just BottomRight

        "bottom-left" ->
            Just BottomLeft

        _ ->
            Nothing


hourFormatToString : HourFormat -> String
hourFormatToString hourFormat =
    case hourFormat of
        Auto ->
            "auto"

        TwentyFourHour ->
            "false"

        TwelveHour ->
            "true"


hourFormatFromString : String -> Maybe HourFormat
hourFormatFromString s =
    case s of
        "auto" ->
            Just Auto

        "false" ->
            Just TwentyFourHour

        "true" ->
            Just TwelveHour

        _ ->
            Nothing


labelToString : Label -> String
labelToString label =
    case label of
        City ->
            "city"

        Abbreviation ->
            "abbr"

        Offset ->
            "offset"

        CityAndOffset ->
            "city-offset"

        NoLabel ->
            "none"


labelFromString : String -> Maybe Label
labelFromString s =
    case s of
        "city" ->
            Just City

        "abbr" ->
            Just Abbreviation

        "offset" ->
            Just Offset

        "city-offset" ->
            Just CityAndOffset

        "none" ->
            Just NoLabel

        _ ->
            Nothing


sizeToString : Size -> String
sizeToString size =
    case size of
        Small ->
            "s"

        Medium ->
            "m"

        Large ->
            "l"


sizeFromString : String -> Maybe Size
sizeFromString s =
    case s of
        "s" ->
            Just Small

        "m" ->
            Just Medium

        "l" ->
            Just Large

        _ ->
            Nothing
