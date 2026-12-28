import Foundation
import KitchnCore
import Synchronization

/// Les vidéos partent par une session d'arrière-plan : le système continue leur envoi, application quittée ou téléphone
/// verrouillé, puis réveille l'application pour créer le message.
final class BackgroundTransport: HTTPTransport {
  private let direct = URLSessionTransport()
  private let uploads = Uploads()
  private let session: URLSession

  init() {
    let configuration = URLSessionConfiguration.background(
      withIdentifier: "\(Bundle.main.bundleIdentifier ?? "dev.kitchn.app").videos")
    configuration.timeoutIntervalForResource = 30 * 60
    session = URLSession(configuration: configuration, delegate: uploads, delegateQueue: nil)
    // Restes d'une exécution précédente : plus personne n'attend leur fin
    session.getAllTasks { [uploads] tasks in
      for task in tasks where !uploads.isKnown(task) { task.cancel() }
    }
  }

  func send(_ request: URLRequest) async throws -> (body: Data, status: Int) {
    try await direct.send(request)
  }

  func upload(
    _ request: URLRequest, file: URL, progress: @escaping @Sendable (Double) -> Void
  ) async throws -> (body: Data, status: Int) {
    try await withCheckedThrowingContinuation { continuation in
      let task = session.uploadTask(with: request, fromFile: file)
      uploads.add(task, progress: progress, continuation: continuation)
      task.resume()
    }
  }
}

private final class Uploads: NSObject, URLSessionDataDelegate {
  private struct Upload {
    let progress: @Sendable (Double) -> Void
    let continuation: CheckedContinuation<(body: Data, status: Int), any Error>
    var body = Data()
  }

  private let current = Mutex<[Int: Upload]>([:])

  func add(
    _ task: URLSessionTask, progress: @escaping @Sendable (Double) -> Void,
    continuation: CheckedContinuation<(body: Data, status: Int), any Error>
  ) {
    let upload = Upload(progress: progress, continuation: continuation)
    current.withLock { $0[task.taskIdentifier] = upload }
  }

  func isKnown(_ task: URLSessionTask) -> Bool {
    current.withLock { $0[task.taskIdentifier] != nil }
  }

  func urlSession(
    _ session: URLSession, task: URLSessionTask, didSendBodyData bytesSent: Int64,
    totalBytesSent: Int64, totalBytesExpectedToSend: Int64
  ) {
    guard totalBytesExpectedToSend > 0 else { return }
    let progress = current.withLock { $0[task.taskIdentifier]?.progress }
    progress?(Double(totalBytesSent) / Double(totalBytesExpectedToSend))
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    current.withLock { $0[dataTask.taskIdentifier]?.body.append(data) }
  }

  func urlSession(
    _ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?
  ) {
    guard let upload = current.withLock({ $0.removeValue(forKey: task.taskIdentifier) }) else {
      return
    }
    if let response = task.response as? HTTPURLResponse, error == nil {
      upload.continuation.resume(returning: (upload.body, response.statusCode))
    } else {
      upload.continuation.resume(throwing: error ?? APIError.unreadable)
    }
  }
}
