port module Main exposing (main)

{-| Timezone Clock frontend.

The same page is loaded by Zoom in two places, and the JS bootstrap (`public/app.js`) tells
Elm which one through the `context` flag:

  - the meeting sidebar (`inMeeting`), or a plain browser (`preview`): the settings panel
  - the camera webview (`inCamera`), or `/?view=camera` in a browser: the clock overlay that
    Zoom composites onto the participant's video

All Zoom SDK calls, localStorage and `Intl` time zone reads stay in JS behind the ports below.

-}

import Browser
import Clock exposing (Reading)
import Html exposing (Html, button, div, em, footer, h1, h2, header, input, label, main_, option, p, section, select, span, text)
import Html.Attributes exposing (attribute, checked, class, disabled, selected, type_, value)
import Html.Events exposing (onCheck, onClick, onInput)
import Json.Decode as Decode exposing (Decoder)
import Json.Encode as Encode
import Settings exposing (Settings)
import Time



-- PORTS


{-| Persist settings in localStorage.
-}
port saveSettings : Encode.Value -> Cmd msg


{-| Sidebar: start / stop Camera Mode (runRenderingContext / closeRenderingContext).
-}
port startOverlay : () -> Cmd msg


port stopOverlay : () -> Cmd msg


{-| Sidebar: push settings to the running overlay (zoomSdk.postMessage).
-}
port sendSettingsToOverlay : Encode.Value -> Cmd msg


{-| Sidebar: close the app panel (zoomSdk.sendAppToBackground). The clock keeps running.
-}
port hideApp : () -> Cmd msg


{-| Camera: draw the participant's camera and this webview, with the given mirroring.
-}
port drawCamera : Bool -> Cmd msg


{-| The current time in the participant's time zone, every second.
-}
port clockTick : (Decode.Value -> msg) -> Sub msg


{-| Sidebar: outcome of startOverlay, stopOverlay or sendSettingsToOverlay.
`{ action : "start" | "stop" | "update", error : String | null }`
-}
port overlayResult : (Decode.Value -> msg) -> Sub msg


{-| Camera: settings sent by the sidebar.
-}
port settingsReceived : (Decode.Value -> msg) -> Sub msg



-- MODEL


type alias Model =
    { timeZone : String
    , reading : Reading
    , settings : Settings
    , page : Page
    }


type Page
    = Sidebar SidebarState
    | Camera { inZoom : Bool }
    | BadFlags String


type alias SidebarState =
    { mode : Mode
    , overlay : Overlay
    , status : Maybe Status
    , footer : String
    , hideOnStart : Bool
    }


type Mode
    = Preview
    | InMeeting
    | OutsideMeeting


type Overlay
    = Stopped
    | Starting
    | Running
    | Stopping
    | WaitingForVideo { retrying : Bool }


{-| Camera Mode needs the participant's video to be sending. Right after joining (e.g. when Zoom
auto-opens the app) it usually isn't yet, so we retry this often until it is.
-}
videoRetryIntervalMs : Float
videoRetryIntervalMs =
    2000


waitingForVideoStatus : Status
waitingForVideoStatus =
    Status Warning "Waiting for your video: the clock appears as soon as your camera is on."


type alias Status =
    { kind : StatusKind
    , message : String
    }


type StatusKind
    = Success
    | Warning
    | Failure


type alias Flags =
    { context : String
    , timeZone : String
    , settings : Settings
    , reading : Reading
    , zoom : Maybe ZoomInfo
    }


type alias ZoomInfo =
    { clientVersion : String
    , product : Maybe String
    , runningContext : String
    , unsupportedApis : List String
    , openedBy : Maybe String
    }


flagsDecoder : Decoder Flags
flagsDecoder =
    Decode.map5 Flags
        (Decode.field "context" Decode.string)
        (Decode.field "timeZone" Decode.string)
        (Decode.field "settings" Settings.decoder)
        (Decode.field "reading" Clock.readingDecoder)
        (Decode.field "zoom" (Decode.nullable zoomInfoDecoder))


zoomInfoDecoder : Decoder ZoomInfo
zoomInfoDecoder =
    Decode.map5 ZoomInfo
        (Decode.field "clientVersion" Decode.string)
        (Decode.maybe (Decode.field "product" Decode.string))
        (Decode.field "runningContext" Decode.string)
        (Decode.oneOf [ Decode.field "unsupportedApis" (Decode.list Decode.string), Decode.succeed [] ])
        (Decode.maybe (Decode.field "openedBy" Decode.string))


init : Decode.Value -> ( Model, Cmd Msg )
init rawFlags =
    case Decode.decodeValue flagsDecoder rawFlags of
        Ok flags ->
            initPage flags

        Err error ->
            ( { timeZone = "UTC"
              , reading = { hour = 0, minute = 0, second = 0, offsetMinutes = 0, abbreviation = "UTC", prefers12Hour = False }
              , settings = Settings.default
              , page = BadFlags (Decode.errorToString error)
              }
            , Cmd.none
            )


initPage : Flags -> ( Model, Cmd Msg )
initPage flags =
    let
        model page =
            { timeZone = flags.timeZone
            , reading = flags.reading
            , settings = flags.settings
            , page = page
            }
    in
    case flags.context of
        "inCamera" ->
            ( model (Camera { inZoom = True }), drawCamera flags.settings.mirror )

        "preview-camera" ->
            ( model (Camera { inZoom = False }), Cmd.none )

        context ->
            let
                mode =
                    case context of
                        "preview" ->
                            Preview

                        "inMeeting" ->
                            InMeeting

                        "inWebinar" ->
                            InMeeting

                        "inCollaborate" ->
                            InMeeting

                        _ ->
                            -- e.g. inMainClient: opened outside a meeting
                            OutsideMeeting

                status =
                    initialStatus mode flags.zoom

                -- Start the overlay as soon as the app opens in a meeting (including when Zoom
                -- auto-opens it), if the user wants that and the client has the APIs we need.
                autoStart =
                    flags.settings.autoStart && mode == InMeeting && status == Nothing

                -- Zoom opened the app by itself at meeting start ("uiToggleAuto": the user's
                -- auto-open setting; "apiAuto": an auto-open API), not the user clicking it.
                openedByZoom =
                    case Maybe.andThen .openedBy flags.zoom of
                        Just "uiToggleAuto" ->
                            True

                        Just "apiAuto" ->
                            True

                        _ ->
                            False
            in
            ( model
                (Sidebar
                    { mode = mode
                    , overlay =
                        if autoStart then
                            Starting

                        else
                            Stopped
                    , status = status
                    , footer = footerText flags.zoom
                    , hideOnStart = autoStart && openedByZoom && flags.settings.autoHide
                    }
                )
            , if autoStart then
                startOverlay ()

              else
                Cmd.none
            )


initialStatus : Mode -> Maybe ZoomInfo -> Maybe Status
initialStatus mode zoom =
    case ( mode, Maybe.map .unsupportedApis zoom ) of
        ( Preview, _ ) ->
            Just (Status Warning "Browser preview: the Zoom Apps SDK is not available here. Install the app and open it from a Zoom meeting.")

        ( OutsideMeeting, _ ) ->
            Just (Status Warning "Join a meeting, then open this app from the Apps panel to show your clock on your video.")

        ( InMeeting, Just ((_ :: _) as unsupported) ) ->
            Just (Status Failure ("This Zoom client does not support: " ++ String.join ", " unsupported ++ ". Update Zoom to 5.10.6 or newer."))

        ( InMeeting, _ ) ->
            Nothing


footerText : Maybe ZoomInfo -> String
footerText zoom =
    case zoom of
        Just info ->
            "Zoom " ++ info.clientVersion ++ " · " ++ Maybe.withDefault "desktop" info.product ++ " · " ++ info.runningContext

        Nothing ->
            "Not running inside Zoom"



-- UPDATE


type Msg
    = Ticked Decode.Value
    | ChangedPosition String
    | ChangedHourFormat String
    | ChangedLabel String
    | ChangedSize String
    | ToggledSeconds Bool
    | ToggledMirror Bool
    | ToggledAutoStart Bool
    | ToggledAutoHide Bool
    | ClickedStart
    | ClickedStop
    | ClickedStopWaiting
    | RetryStart
    | GotOverlayResult Decode.Value
    | ReceivedSettings Decode.Value


update : Msg -> Model -> ( Model, Cmd Msg )
update msg model =
    case ( msg, model.page ) of
        ( Ticked value, _ ) ->
            case Decode.decodeValue Clock.readingDecoder value of
                Ok reading ->
                    ( { model | reading = reading }, Cmd.none )

                Err _ ->
                    ( model, Cmd.none )

        ( ChangedPosition s, Sidebar state ) ->
            editSettings (\settings -> { settings | position = parseOr settings.position Settings.positionFromString s }) state model

        ( ChangedHourFormat s, Sidebar state ) ->
            editSettings (\settings -> { settings | hourFormat = parseOr settings.hourFormat Settings.hourFormatFromString s }) state model

        ( ChangedLabel s, Sidebar state ) ->
            editSettings (\settings -> { settings | label = parseOr settings.label Settings.labelFromString s }) state model

        ( ChangedSize s, Sidebar state ) ->
            editSettings (\settings -> { settings | size = parseOr settings.size Settings.sizeFromString s }) state model

        ( ToggledSeconds on, Sidebar state ) ->
            editSettings (\settings -> { settings | seconds = on }) state model

        ( ToggledMirror on, Sidebar state ) ->
            editSettings (\settings -> { settings | mirror = on }) state model

        ( ToggledAutoStart on, Sidebar state ) ->
            editSettings (\settings -> { settings | autoStart = on }) state model

        ( ToggledAutoHide on, Sidebar state ) ->
            editSettings (\settings -> { settings | autoHide = on }) state model

        ( ClickedStart, Sidebar state ) ->
            case state.mode of
                InMeeting ->
                    ( { model | page = Sidebar { state | overlay = Starting, hideOnStart = False } }, startOverlay () )

                _ ->
                    ( { model | page = Sidebar { state | status = Just (Status Warning "Open this app inside a Zoom meeting to put the clock on your video.") } }
                    , Cmd.none
                    )

        ( ClickedStop, Sidebar state ) ->
            ( { model | page = Sidebar { state | overlay = Stopping } }, stopOverlay () )

        ( ClickedStopWaiting, Sidebar state ) ->
            ( { model | page = Sidebar { state | overlay = Stopped, status = Nothing, hideOnStart = False } }, Cmd.none )

        ( RetryStart, Sidebar state ) ->
            case state.overlay of
                WaitingForVideo { retrying } ->
                    if retrying then
                        ( model, Cmd.none )

                    else
                        ( { model | page = Sidebar { state | overlay = WaitingForVideo { retrying = True } } }, startOverlay () )

                _ ->
                    ( model, Cmd.none )

        ( GotOverlayResult value, Sidebar state ) ->
            case Decode.decodeValue overlayResultDecoder value of
                Ok result ->
                    ( { model | page = Sidebar (applyOverlayResult result state) }
                    , -- Close the panel when Zoom auto-opened the app and the clock then started on
                      -- its own. Never when the user opened the panel or clicked Show.
                      if result.action == "start" && result.error == Nothing && state.hideOnStart then
                        hideApp ()

                      else
                        Cmd.none
                    )

                Err _ ->
                    ( model, Cmd.none )

        ( ReceivedSettings value, Camera camera ) ->
            let
                settings =
                    Decode.decodeValue Settings.decoder value
                        |> Result.withDefault model.settings

                redraw =
                    if camera.inZoom && settings.mirror /= model.settings.mirror then
                        drawCamera settings.mirror

                    else
                        Cmd.none
            in
            ( { model | settings = settings }
            , Cmd.batch [ saveSettings (Settings.encode settings), redraw ]
            )

        _ ->
            ( model, Cmd.none )


editSettings : (Settings -> Settings) -> SidebarState -> Model -> ( Model, Cmd Msg )
editSettings edit state model =
    let
        settings =
            edit model.settings

        encoded =
            Settings.encode settings
    in
    ( { model | settings = settings }
    , Cmd.batch
        [ saveSettings encoded
        , if state.overlay == Running then
            sendSettingsToOverlay encoded

          else
            Cmd.none
        ]
    )


parseOr : a -> (String -> Maybe a) -> String -> a
parseOr current parse s =
    Maybe.withDefault current (parse s)


type alias OverlayResult =
    { action : String
    , error : Maybe String
    }


overlayResultDecoder : Decoder OverlayResult
overlayResultDecoder =
    Decode.map2 OverlayResult
        (Decode.field "action" Decode.string)
        (Decode.field "error" (Decode.nullable Decode.string))


applyOverlayResult : OverlayResult -> SidebarState -> SidebarState
applyOverlayResult result state =
    case ( result.action, result.error ) of
        ( "start", Nothing ) ->
            { state | overlay = Running, status = Just (Status Success "Your local time is now shown on your video for everyone in the meeting.") }

        ( "start", Just error ) ->
            case state.overlay of
                Stopped ->
                    -- The user stopped waiting while a retry was in flight.
                    state

                _ ->
                    if isVideoNotSending error then
                        { state | overlay = WaitingForVideo { retrying = False }, status = Just waitingForVideoStatus }

                    else if isAlreadyRunning error then
                        -- Camera Mode is still running from before this sidebar loaded (e.g. the
                        -- sidebar was reopened while the clock was on): adopt it.
                        { state | overlay = Running, status = Just (Status Success "Your local time is shown on your video for everyone in the meeting.") }

                    else
                        { state | overlay = Stopped, status = Just (Status Failure ("Could not start the overlay: " ++ error)) }

        ( "stop", Nothing ) ->
            { state | overlay = Stopped, status = Just (Status Success "Clock removed from your video.") }

        ( "stop", Just error ) ->
            { state | overlay = Running, status = Just (Status Failure ("Could not stop the overlay: " ++ error)) }

        ( "update", Just error ) ->
            { state | status = Just (Status Warning ("Could not update the overlay: " ++ error)) }

        _ ->
            state


{-| Zoom's runRenderingContext error when the participant's camera is off or not started yet.
-}
isVideoNotSending : String -> Bool
isVideoNotSending error =
    String.contains "video is not sending" (String.toLower error)


{-| Zoom's runRenderingContext error when Camera Mode is already running, e.g. "The app already
called render Js-api first".
-}
isAlreadyRunning : String -> Bool
isAlreadyRunning error =
    String.contains "already called render" (String.toLower error)



-- SUBSCRIPTIONS


subscriptions : Model -> Sub Msg
subscriptions model =
    Sub.batch
        [ clockTick Ticked
        , case model.page of
            Sidebar state ->
                case state.overlay of
                    WaitingForVideo { retrying } ->
                        Sub.batch
                            [ overlayResult GotOverlayResult
                            , if retrying then
                                Sub.none

                              else
                                Time.every videoRetryIntervalMs (\_ -> RetryStart)
                            ]

                    _ ->
                        overlayResult GotOverlayResult

            Camera _ ->
                settingsReceived ReceivedSettings

            BadFlags _ ->
                Sub.none
        ]



-- VIEW


view : Model -> Html Msg
view model =
    case model.page of
        Sidebar state ->
            viewSidebar model state

        Camera _ ->
            div [ class "overlay" ] [ viewBadge model ]

        BadFlags error ->
            main_ [ class "panel" ]
                [ section [ class "status", attribute "data-kind" "err" ] [ text ("Could not start the app: " ++ error) ] ]


viewBadge : Model -> Html msg
viewBadge model =
    let
        labelText =
            Clock.formatLabel model.settings.label model.timeZone model.reading
    in
    div
        [ class "clock-badge"
        , attribute "data-position" (Settings.positionToString model.settings.position)
        , attribute "data-size" (Settings.sizeToString model.settings.size)
        ]
        [ span [ class "clock-time" ] [ text (Clock.formatTime model.settings.hourFormat model.settings.seconds model.reading) ]
        , -- An empty label must have no text node at all so CSS `:empty` hides it.
          span [ class "clock-label" ]
            (if String.isEmpty labelText then
                []

             else
                [ text labelText ]
            )
        ]


viewSidebar : Model -> SidebarState -> Html Msg
viewSidebar model state =
    main_ [ class "panel" ]
        [ header [ class "panel-header" ]
            [ h1 [] [ text "Timezone Clock" ]
            , p [ class "muted" ] [ text "Stamp your local time on your video so everyone knows what time it is where you are." ]
            ]
        , viewStatus state.status
        , section [ class "card" ]
            [ div [ class "row" ]
                [ div []
                    [ div [ class "eyebrow" ] [ text "Detected time zone" ]
                    , div [ class "tz" ] [ text model.timeZone ]
                    ]
                , div [ class "preview-clock" ] [ text (Clock.formatTime model.settings.hourFormat True model.reading) ]
                ]
            ]
        , section [ class "card" ]
            [ h2 [] [ text "Overlay" ]
            , viewOverlayButton state
            , checkboxField "Show the clock automatically" ToggledAutoStart model.settings.autoStart
            , if model.settings.autoStart then
                label [ class "field checkbox sub" ]
                    [ input [ type_ "checkbox", checked model.settings.autoHide, onCheck ToggledAutoHide ] []
                    , span [] [ text "Close this panel automatically" ]
                    ]

              else
                text ""
            , p [ class "hint" ] [ text "Each participant runs this app once; their own clock is then part of their video stream and visible to everyone, with no extra setup." ]
            , p [ class "hint" ]
                [ text "Your self-view may flip when the clock starts; others see you normally. Tick "
                , em [] [ text "Mirror my video" ]
                , text " below to keep your usual self-view."
                ]
            ]
        , viewAppearance model.settings
        , section [ class "card preview-card" ]
            [ h2 [] [ text "Preview" ]
            , div [ class "preview-frame" ]
                [ div [ class "preview-person" ] []
                , viewBadge model
                ]
            ]
        , footer [ class "muted small" ] [ text state.footer ]
        ]


viewStatus : Maybe Status -> Html msg
viewStatus status =
    case status of
        Just { kind, message } ->
            section [ class "status", attribute "aria-live" "polite", attribute "data-kind" (statusKindToString kind) ] [ text message ]

        Nothing ->
            section [ class "status", attribute "aria-live" "polite" ] []


statusKindToString : StatusKind -> String
statusKindToString kind =
    case kind of
        Success ->
            "ok"

        Warning ->
            "warn"

        Failure ->
            "err"


viewOverlayButton : SidebarState -> Html Msg
viewOverlayButton state =
    case state.overlay of
        Running ->
            button [ class "btn", onClick ClickedStop ] [ text "Hide the clock" ]

        Stopping ->
            button [ class "btn", disabled True ] [ text "Hide the clock" ]

        WaitingForVideo _ ->
            button [ class "btn", onClick ClickedStopWaiting ] [ text "Stop waiting" ]

        _ ->
            button
                [ class "btn primary"
                , onClick ClickedStart
                , disabled (state.overlay == Starting || state.mode == OutsideMeeting)
                ]
                [ text
                    (if state.mode == Preview then
                        "Available inside a Zoom meeting"

                     else
                        "Show my local time on my video"
                    )
                ]


viewAppearance : Settings -> Html Msg
viewAppearance settings =
    section [ class "card" ]
        [ h2 [] [ text "Appearance" ]
        , selectField "Position"
            ChangedPosition
            (Settings.positionToString settings.position)
            [ ( "top-right", "Top right" )
            , ( "top-left", "Top left" )
            , ( "bottom-right", "Bottom right" )
            , ( "bottom-left", "Bottom left" )
            ]
        , selectField "Hour format"
            ChangedHourFormat
            (Settings.hourFormatToString settings.hourFormat)
            [ ( "auto", "Follow my system" )
            , ( "false", "24-hour (14:05)" )
            , ( "true", "12-hour (2:05 PM)" )
            ]
        , selectField "Label under the time"
            ChangedLabel
            (Settings.labelToString settings.label)
            [ ( "city", "City (Paris)" )
            , ( "abbr", "Abbreviation (CEST)" )
            , ( "offset", "UTC offset (UTC+2)" )
            , ( "city-offset", "City and offset" )
            , ( "none", "None" )
            ]
        , selectField "Size"
            ChangedSize
            (Settings.sizeToString settings.size)
            [ ( "s", "Small" )
            , ( "m", "Medium" )
            , ( "l", "Large" )
            ]
        , checkboxField "Show seconds" ToggledSeconds settings.seconds
        , checkboxField "Mirror my video (like a mirror; others will see it mirrored too)" ToggledMirror settings.mirror
        ]


selectField : String -> (String -> Msg) -> String -> List ( String, String ) -> Html Msg
selectField labelText toMsg current choices =
    label [ class "field" ]
        [ span [] [ text labelText ]
        , select [ onInput toMsg ]
            (List.map
                (\( v, optionText ) -> option [ value v, selected (v == current) ] [ text optionText ])
                choices
            )
        ]


checkboxField : String -> (Bool -> Msg) -> Bool -> Html Msg
checkboxField labelText toMsg isChecked =
    label [ class "field checkbox" ]
        [ input [ type_ "checkbox", checked isChecked, onCheck toMsg ] []
        , span [] [ text labelText ]
        ]



-- MAIN


main : Program Decode.Value Model Msg
main =
    Browser.element
        { init = init
        , update = update
        , subscriptions = subscriptions
        , view = view
        }
