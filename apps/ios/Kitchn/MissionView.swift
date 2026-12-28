import KitchnCore
import SwiftUI

/// Une mission : l'action du moment d'abord, puis les messages, le lieu et la panne.
struct MissionView: View {
  private let session: AppSession
  private let tracker: TravelTracker
  @State private var screen: MissionScreen
  @State private var library: MediaLibrary
  @State private var isWithdrawing = false
  @State private var sheet: MissionSheet?
  @FocusState private var isEnteringCode: Bool
  @Environment(\.dismiss) private var dismiss
  @Environment(\.openURL) private var openURL
  @Environment(\.scenePhase) private var scenePhase

  init(session: AppSession, tracker: TravelTracker, missionID: String) {
    self.session = session
    self.tracker = tracker
    _screen = State(
      initialValue: MissionScreen(session: session, tracker: tracker, missionID: missionID))
    _library = State(initialValue: MediaLibrary(session: session))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Mission")
      .navigationBarTitleDisplayMode(.inline)
      .task(id: scenePhase == .active) {
        if scenePhase == .active { await screen.follow() }
      }
      .sheet(item: $sheet) { page($0) }
      .onChange(of: screen.isWithdrawn) { dismiss() }
      .onChange(of: tracker.mission) { _, mission in
        if let mission { Task { await screen.receive(mission) } }
      }
      // Le code est complet : le bouton pour l'envoyer était sous le clavier
      .onChange(of: screen.code) { _, code in
        if code.count == 4 { isEnteringCode = false }
      }
  }

  @ViewBuilder private func page(_ sheet: MissionSheet) -> some View {
    switch sheet {
    case .report:
      ReportView(session: session, missionID: screen.missionID) { await screen.refresh() }
    case .form(let quote):
      QuoteFormView(session: session, missionID: screen.missionID, quote: quote) {
        await screen.refresh()
      }
    case .quote(let quote): TechnicianQuoteView(quote: quote)
    case .intervention(let report):
      InterventionFormView(
        session: session, missionID: screen.missionID, report: report,
        hasUnsentPhotos: !screen.photos.uploads.isEmpty
      ) { outcome in
        if outcome == .completed { screen.end() } else { await screen.refresh() }
      }
    }
  }

  @ViewBuilder private var content: some View {
    switch screen.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .loaded(let mission, let warning):
      List {
        if let warning { WarningRow(message: warning) }
        summary(mission)
        if let error = screen.error {
          Section { FormError(message: error) }
        }
        travel(mission)
        position(mission)
        code(mission)
        Section {
          MessagesRow(
            session: session, conversation: screen.conversation,
            counterpart: mission.place.name ?? "Messages", unread: screen.unreadMessages,
            library: library)
        }
        place(mission)
        Section("Panne décrite par le client") {
          Text(mission.description)
          if !mission.attachments.isEmpty {
            MediaStrip(media: mission.attachments, library: library)
          }
        }
        EquipmentSection(equipment: mission.equipment)
        withdrawal(mission)
      }
      .scrollContentBackground(.hidden)
      .scrollDismissesKeyboard(.interactively)
      .refreshable { await screen.refresh() }
    case .ended:
      ContentUnavailableView(
        "Mission close", systemImage: "wrench.and.screwdriver",
        description: Text(
          "Elle est terminée ou ne vous est plus confiée. Vos missions terminées restent dans l'onglet Missions."
        ))
    case .failed(let message):
      LoadFailure(message: message) { await screen.refresh() }
    }
  }

  private func summary(_ mission: Mission) -> some View {
    Section {
      VStack(alignment: .leading, spacing: 8) {
        Text(mission.equipment.name)
          .font(.title2.bold())
          .accessibilityAddTraits(.isHeader)
        Pill(mission.urgency.label, tone: mission.urgency.isUrgent ? .danger : .neutral)
        Text(status(mission))
          .fontWeight(.medium)
          .padding(.top, 4)
        if mission.isOnTheWay {
          if let arrival = mission.expectedArrival { Label(arrival, systemImage: "car") }
          if let progress = mission.arrivalProgress { Text(progress) }
        }
      }
      .padding(.vertical, 4)
      LabeledContent("Vous percevez pour le déplacement", value: mission.fee)
    }
  }

  private func status(_ mission: Mission) -> String {
    if screen.work?.intervention != nil { return "Intervention en cours" }
    return (mission.isOnTheWay ? mission.travel : nil) ?? mission.step().label
  }

  /// Ce que la mission attend maintenant : partir, confirmer qu'on est en route, ou poursuivre sur place.
  @ViewBuilder private func travel(_ mission: Mission) -> some View {
    if let arrival = mission.confirmedArrival {
      Section {
        Label(arrival, systemImage: "mappin.and.ellipse")
      }
      OnSiteSections(
        screen: screen, tracker: tracker, mission: mission, library: library, sheet: $sheet)
    } else if let question = mission.lateQuestion {
      Section("Êtes-vous toujours en route ?") {
        Text(question)
        PrimaryButton(
          "Je suis toujours en route", icon: "car", isRunning: screen.running == .confirmOnTheWay
        ) { await screen.perform(.confirmOnTheWay) }
      }
    } else if mission.allows(.startTravel) {
      Section {
        PrimaryButton("Je pars", icon: "car", isRunning: screen.running == .startTravel) {
          await screen.perform(.startTravel)
        }
        .listRowInsets(EdgeInsets())
        .listRowBackground(Color.clear)
      } footer: {
        Text(
          "Le client est prévenu de votre départ et de votre heure d'arrivée estimée. Votre position est partagée du départ à l'arrivée, même téléphone rangé."
        )
      }
    }
  }

  @ViewBuilder private func position(_ mission: Mission) -> some View {
    if mission.isOnTheWay, let problem = tracker.problem {
      Section {
        Text(problem)
        if tracker.needsSettings, let settings = URL(string: UIApplication.openSettingsURLString) {
          Button("Ouvrir Réglages") { openURL(settings) }
            .frame(minHeight: 44)
        }
      }
    }
  }

  @ViewBuilder private func code(_ mission: Mission) -> some View {
    if mission.allows(.enterCode) {
      Section {
        LabeledField("Code du client") {
          TextField("4 chiffres", text: $screen.code)
            .keyboardType(.numberPad)
            .textContentType(.oneTimeCode)
            .monospacedDigit()
            .focused($isEnteringCode)
        }
        Button("Valider mon arrivée") {
          isEnteringCode = false
          Task { await screen.perform(.confirmArrival) }
        }
        .frame(maxWidth: .infinity, minHeight: 44)
        .disabled(screen.running != nil)
      } header: {
        Text("Déjà sur place ?")
      } footer: {
        Text("Le client voit ce code dans le suivi de sa demande.")
      }
    }
  }

  private func place(_ mission: Mission) -> some View {
    let place = mission.place
    return Section("Lieu et contact") {
      VStack(alignment: .leading, spacing: 2) {
        if let name = place.name {
          Text(name)
            .fontWeight(.medium)
        }
        if let kind = place.kind {
          Text(kind)
            .font(.subheadline)
            .foregroundStyle(Color(.inkMuted))
        }
        Text(place.address)
      }
      .accessibilityElement(children: .combine)
      if let directions = place.directions {
        Button("Itinéraire", systemImage: "map") { openURL(directions) }
          .frame(minHeight: 44)
      }
      if let call = place.call {
        Button("Appeler \(place.contactName ?? "le contact")", systemImage: "phone") {
          openURL(call)
        }
        .frame(minHeight: 44)
      }
      if let access = place.accessInstructions {
        LabeledContent("Accès") { Text(access) }
      }
      if let photo = mission.accessPhoto {
        MediaStrip(media: [photo], library: library)
      }
    }
  }

  @ViewBuilder private func withdrawal(_ mission: Mission) -> some View {
    if mission.allows(.withdraw) {
      Section {
        Button("Me désister", role: .destructive) { isWithdrawing = true }
          .disabled(screen.running != nil)
          .alert("Vous désister de cette mission ?", isPresented: $isWithdrawing) {
            Button("Me désister", role: .destructive) {
              Task { await screen.perform(.withdraw) }
            }
            Button("Retour", role: .cancel) {}
          } message: {
            Text(
              "La demande est proposée aussitôt aux autres techniciens. Aucun frais de déplacement ne vous est dû."
            )
          }
      }
    }
  }
}
